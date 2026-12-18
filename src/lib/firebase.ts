import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  setDoc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const firebaseKeyResponse = await fetch('/api/config/firebase', {
  headers: { Accept: 'application/json' },
});
if (!firebaseKeyResponse.ok) {
  throw new Error('Firebase configuration is unavailable. Check the Worker FIREBASE_API_KEY secret.');
}
const firebaseKeyConfig = (await firebaseKeyResponse.json()) as { apiKey?: string };
if (!firebaseKeyConfig.apiKey) {
  throw new Error('Firebase API key is missing from the runtime configuration.');
}

const app = initializeApp({ ...firebaseConfig, apiKey: firebaseKeyConfig.apiKey });
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;

export type OperationTypeValue = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationTypeValue;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationTypeValue,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function subscribeFirebaseAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export async function signInWithGoogleCloud(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutGoogleCloud(): Promise<void> {
  await signOut(auth);
}

export async function syncOrderToFirestore(order: {
  orderId: string;
  customerName: string;
  phoneE164: string;
  shippingAddress: string;
  paymentMethod: 'cod' | 'card' | 'online';
  paymentStatus: 'paid' | 'pending_cod' | 'pending_demo';
  paymentReference: string;
  subtotal: number;
  total: number;
  status:
    | 'awaiting_whatsapp_confirmation'
    | 'confirmed'
    | 'crafted'
    | 'shipped'
    | 'out_for_delivery'
    | 'delivered';
  trackingNumber: string;
  itemsSummary: string;
  latestMessage?: {
    messageId: string;
    eventType:
      | 'admin_alert'
      | 'awaiting_confirmation'
      | 'order_confirmed'
      | 'crafted'
      | 'shipped'
      | 'out_for_delivery'
      | 'delivered';
    body: string;
    provider: 'meta_cloud' | 'twilio' | 'sandbox_preview';
    deliveryStatus: 'sent' | 'delivered' | 'queued';
  };
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const orderPath = `orders/${order.orderId}`;
  try {
    await setDoc(doc(db, 'orders', order.orderId), {
      orderId: order.orderId,
      userId: user.uid,
      customerName: order.customerName.slice(0, 100),
      phoneE164: order.phoneE164.slice(0, 20),
      shippingAddress: order.shippingAddress.slice(0, 240),
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      paymentReference: order.paymentReference.slice(0, 80),
      subtotal: order.subtotal,
      total: order.total,
      status: order.status,
      trackingNumber: order.trackingNumber.slice(0, 40),
      itemsSummary: order.itemsSummary.slice(0, 400),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, orderPath);
  }

  if (order.latestMessage) {
    const msgPath = `orders/${order.orderId}/messages/${order.latestMessage.messageId}`;
    try {
      await setDoc(doc(db, 'orders', order.orderId, 'messages', order.latestMessage.messageId), {
        messageId: order.latestMessage.messageId,
        orderId: order.orderId,
        userId: user.uid,
        recipientPhone: order.phoneE164.slice(0, 20),
        eventType: order.latestMessage.eventType,
        body: order.latestMessage.body.slice(0, 1000),
        provider: order.latestMessage.provider,
        deliveryStatus: order.latestMessage.deliveryStatus,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, msgPath);
    }
  }
}

export async function syncOrderStatusToFirestore(params: {
  orderId: string;
  phoneE164: string;
  status:
    | 'awaiting_whatsapp_confirmation'
    | 'confirmed'
    | 'crafted'
    | 'shipped'
    | 'out_for_delivery'
    | 'delivered';
  latestMessage?: {
    messageId: string;
    eventType:
      | 'admin_alert'
      | 'awaiting_confirmation'
      | 'order_confirmed'
      | 'crafted'
      | 'shipped'
      | 'out_for_delivery'
      | 'delivered';
    body: string;
    provider: 'meta_cloud' | 'twilio' | 'sandbox_preview';
    deliveryStatus: 'sent' | 'delivered' | 'queued';
  };
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const orderPath = `orders/${params.orderId}`;
  try {
    await updateDoc(doc(db, 'orders', params.orderId), {
      status: params.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, orderPath);
  }

  if (params.latestMessage) {
    const msgPath = `orders/${params.orderId}/messages/${params.latestMessage.messageId}`;
    try {
      await setDoc(doc(db, 'orders', params.orderId, 'messages', params.latestMessage.messageId), {
        messageId: params.latestMessage.messageId,
        orderId: params.orderId,
        userId: user.uid,
        recipientPhone: params.phoneE164.slice(0, 20),
        eventType: params.latestMessage.eventType,
        body: params.latestMessage.body.slice(0, 1000),
        provider: params.latestMessage.provider,
        deliveryStatus: params.latestMessage.deliveryStatus,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, msgPath);
    }
  }
}
