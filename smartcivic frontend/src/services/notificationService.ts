import { 
  collection, 
  query, 
  where,
  onSnapshot, 
  addDoc, 
  updateDoc, 
  doc,
  db,
  handleFirestoreError,
  OperationType,
  serverTimestamp,
  orderBy
} from '../firebase';

export type NotificationType = 'info' | 'success' | 'warning' | 'error';

export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  read: boolean;
  createdAt: any;
  relatedComplaintId?: string;
}

export const notificationService = {
  // Subscribe to notifications for a specific user
  subscribeToUserNotifications: (userId: string, callback: (notifications: Notification[]) => void) => {
    const q = query(
      collection(db, 'notifications'), 
      where('userId', '==', userId),
      orderBy('createdAt', 'desc')
    );
    
    return onSnapshot(q, (snapshot) => {
      const notifications = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Notification[];
      callback(notifications);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'notifications');
    });
  },

  // Create a notification
  createNotification: async (notification: Omit<Notification, 'id' | 'createdAt'>) => {
    try {
      const docRef = await addDoc(collection(db, 'notifications'), {
        ...notification,
        createdAt: serverTimestamp()
      });
      return { ...notification, id: docRef.id };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'notifications');
    }
  },

  // Mark notification as read
  markAsRead: async (id: string) => {
    try {
      const docRef = doc(db, 'notifications', id);
      await updateDoc(docRef, { read: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'notifications');
    }
  },

  // Mark all as read
  markAllAsRead: async (notifications: Notification[]) => {
    try {
      const unread = notifications.filter(n => !n.read);
      await Promise.all(unread.map(n => {
        const docRef = doc(db, 'notifications', n.id);
        return updateDoc(docRef, { read: true });
      }));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'notifications');
    }
  }
};
