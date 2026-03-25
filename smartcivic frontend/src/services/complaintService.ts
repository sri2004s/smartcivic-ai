import { 
  collection, 
  query, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc,
  db,
  handleFirestoreError,
  OperationType
} from '../firebase';

// Types
export type Severity = 'Low' | 'Medium' | 'High';
export type Status = 'Pending' | 'Assigned' | 'Dispatched' | 'Resolved';
export type DamageType = 'Pothole' | 'Crack' | 'Waste Management' | 'Street Light' | 'Water Leakage' | 'Public Safety' | 'No Issue' | null;

export interface Complaint {
  id: string;
  name: string;
  location: string;
  lat: number;
  lng: number;
  description: string;
  image: string;
  severity: Severity;
  status: Status;
  damageType: DamageType;
  date: string;
  priorityScore: number;
  authorUid: string;
  assignedAuthority?: string;
}

const USE_DJANGO = import.meta.env.VITE_USE_DJANGO === 'true';
const API_BASE = '/api';

export const complaintService = {
  // Listen for complaints (Real-time with Firebase, Polling or manual refresh with Django)
  subscribeToComplaints: (callback: (complaints: Complaint[]) => void) => {
    if (USE_DJANGO) {
      // For Django, we'll just do an initial fetch and then maybe poll
      // In a real app, you'd use WebSockets (Django Channels)
      fetch(`${API_BASE}/complaints/`)
        .then(res => res.json())
        .then(data => callback(data))
        .catch(err => console.error("Error fetching from Django:", err));
      
      // Polling every 30 seconds as a fallback for real-time
      const interval = setInterval(() => {
        fetch(`${API_BASE}/complaints/`)
          .then(res => res.json())
          .then(data => callback(data))
          .catch(err => console.error("Error polling Django:", err));
      }, 30000);
      
      return () => clearInterval(interval);
    } else {
      // Firebase real-time subscription
      const q = query(collection(db, 'complaints'));
      return onSnapshot(q, (snapshot) => {
        const complaints = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Complaint[];
        callback(complaints);
      }, (error) => {
        handleFirestoreError(error, OperationType.LIST, 'complaints');
      });
    }
  },

  // Create a new complaint
  createComplaint: async (complaint: Omit<Complaint, 'id'>) => {
    if (USE_DJANGO) {
      const response = await fetch(`${API_BASE}/complaints/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(complaint),
      });
      if (!response.ok) throw new Error('Failed to create complaint on Django');
      return await response.json();
    } else {
      const docRef = await addDoc(collection(db, 'complaints'), complaint);
      return { ...complaint, id: docRef.id };
    }
  },

  // Update a complaint status
  updateComplaintStatus: async (id: string, status: Status) => {
    if (USE_DJANGO) {
      const response = await fetch(`${API_BASE}/complaints/${id}/`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) throw new Error('Failed to update complaint on Django');
      return await response.json();
    } else {
      const docRef = doc(db, 'complaints', id);
      await updateDoc(docRef, { status });
    }
  },

  // Update a complaint fully
  updateComplaint: async (id: string, updates: Partial<Complaint>) => {
    if (USE_DJANGO) {
      const response = await fetch(`${API_BASE}/complaints/${id}/`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      if (!response.ok) throw new Error('Failed to update complaint on Django');
      return await response.json();
    } else {
      const docRef = doc(db, 'complaints', id);
      await updateDoc(docRef, updates);
    }
  },

  // Delete a complaint
  deleteComplaint: async (id: string) => {
    if (USE_DJANGO) {
      const response = await fetch(`${API_BASE}/complaints/${id}/`, {
        method: 'DELETE',
      });
      if (!response.ok) throw new Error('Failed to delete complaint on Django');
    } else {
      const docRef = doc(db, 'complaints', id);
      await deleteDoc(docRef);
    }
  }
};
