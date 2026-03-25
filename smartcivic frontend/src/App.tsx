/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, ChangeEvent, FormEvent, createContext, useContext, ReactNode } from 'react';
import { 
  BrowserRouter as Router, 
  Routes, 
  Route, 
  Navigate, 
  useNavigate, 
  useLocation,
  Link
} from 'react-router-dom';
import { 
  Camera, 
  MapPin, 
  AlertTriangle, 
  CheckCircle2, 
  Clock, 
  ChevronRight, 
  Upload, 
  LayoutDashboard, 
  PlusCircle, 
  Menu,
  X,
  ShieldCheck,
  Activity,
  ArrowRight,
  Search,
  Layers,
  Calendar,
  FileText,
  Settings,
  Bell,
  Map as MapIcon,
  LogOut,
  LogIn,
  User as UserIcon,
  Moon,
  Sun
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  PieChart, 
  Pie, 
  Cell,
  LineChart,
  Line,
  AreaChart,
  Area
} from 'recharts';
// Leaflet + OpenStreetMap — no API key required
// CSS is injected dynamically in the LeafletMap component below
import { 
  auth, 
  db,
  googleProvider, 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged, 
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  doc, 
  getDoc, 
  setDoc, 
  FirebaseUser,
  UserCredential,
  serverTimestamp
} from './firebase';

import { 
  Complaint,
  Status,
  DamageType, 
  Severity,
  complaintService 
} from './services/complaintService';
import { geminiService, DetectionResult } from './services/geminiService';
import { notificationService, Notification } from './services/notificationService';

type UserRole = 'citizen';

interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  role: UserRole;
  createdAt: string;
}

// --- Theme Context ---

interface ThemeContextType {
  isDarkMode: boolean;
  toggleDarkMode: () => void;
}

const ThemeContext = createContext<ThemeContextType | null>(null);

const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within a ThemeProvider');
  return context;
};

const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [isDarkMode, setIsDarkMode] = useState(() => {
    const saved = localStorage.getItem('theme');
    return saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches);
  });

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [isDarkMode]);

  const toggleDarkMode = () => setIsDarkMode(!isDarkMode);

  return (
    <ThemeContext.Provider value={{ isDarkMode, toggleDarkMode }}>
      {children}
    </ThemeContext.Provider>
  );
};

// --- Auth Context ---

interface AuthContextType {
  user: FirebaseUser | null;
  userProfile: UserProfile | null;
  loading: boolean;
  login: () => Promise<void>;
  loginWithEmail: (email: string, pass: string) => Promise<UserCredential>;
  signupWithEmail: (email: string, pass: string, name: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};

// --- Auth Provider ---

const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        // Fetch or create user profile
        const userDocRef = doc(db, 'users', firebaseUser.uid);
        try {
          const userDoc = await getDoc(userDocRef);
          if (userDoc.exists()) {
            setUserProfile(userDoc.data() as UserProfile);
          } else {
            const newProfile: any = {
              uid: firebaseUser.uid,
              displayName: firebaseUser.displayName || 'Anonymous Citizen',
              email: firebaseUser.email || '',
              photoURL: firebaseUser.photoURL || '',
              role: 'citizen',
              createdAt: serverTimestamp()
            };
            await setDoc(userDocRef, newProfile);
            setUserProfile({ ...newProfile, createdAt: new Date().toISOString() });
          }
        } catch (error) {
          console.error("Error fetching user profile:", error);
        }
      } else {
        setUserProfile(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  const login = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error("Login failed:", error);
      throw error;
    }
  };

  const loginWithEmail = async (email: string, pass: string) => {
    try {
      return await signInWithEmailAndPassword(auth, email, pass);
    } catch (error) {
      console.error("Email login failed:", error);
      throw error;
    }
  };

  const signupWithEmail = async (email: string, pass: string, name: string) => {
    try {
      const result = await createUserWithEmailAndPassword(auth, email, pass);
      // Create profile immediately
      const userDocRef = doc(db, 'users', result.user.uid);
      const newProfile: any = {
        uid: result.user.uid,
        displayName: name,
        email: email,
        photoURL: '',
        role: 'citizen',
        createdAt: serverTimestamp()
      };
      await setDoc(userDocRef, newProfile);
      setUserProfile({ ...newProfile, createdAt: new Date().toISOString() });
    } catch (error) {
      console.error("Email signup failed:", error);
      throw error;
    }
  };

  const logout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  return (
    <AuthContext.Provider value={{ user, userProfile, loading, login, loginWithEmail, signupWithEmail, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

// --- Components ---

const Navbar = ({ notifications = [] }: { notifications?: Notification[] }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const { userProfile, logout } = useAuth();
  const { isDarkMode, toggleDarkMode } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const unreadCount = notifications.filter(n => !n.read).length;

  const handleMarkAllRead = async () => {
    await notificationService.markAllAsRead(notifications);
  };

  const handleNotificationClick = async (n: Notification) => {
    await notificationService.markAsRead(n.id);
    if (n.relatedComplaintId) {
      navigate('/public');
    }
    setIsNotificationsOpen(false);
  };

  const navItems = [
    { id: 'report', label: 'Report Damage', icon: PlusCircle, path: '/report' },
    { id: 'map', label: 'Live Map', icon: MapIcon, path: '/map' },
    { id: 'public', label: 'Public Dashboard', icon: LayoutDashboard, path: '/public' },
  ];

  const isActive = (path: string) => location.pathname === path;

  return (
    <div className="sticky top-0 z-50">
      <div className="gov-top-bar">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-3 h-3" />
            Official Government Portal
          </span>
          <span className="hidden sm:inline opacity-30">|</span>
          <span className="hidden sm:inline">Secure Civic Network</span>
        </div>
        <div className="flex items-center gap-4">
          <span className="hidden sm:inline">{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</span>
          <div className="flex items-center gap-1 text-emerald-400">
            <div className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse" />
            System Active
          </div>
        </div>
      </div>
      
      <nav className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border-b border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-20 items-center">
            <Link to="/report" className="flex items-center gap-3 cursor-pointer group">
              <div className="bg-gov-forest-900 p-2.5 rounded-2xl shadow-lg shadow-gov-forest-900/20 group-hover:scale-105 transition-all duration-500">
                <Activity className="w-6 h-6 text-white" />
              </div>
              <div className="flex flex-col">
                <span className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white leading-none">CivicSmart AI</span>
                <span className="text-[10px] font-black text-gov-emerald-600 uppercase tracking-[0.2em] mt-1.5">Infrastructure Management</span>
              </div>
            </Link>

            {/* Desktop Nav */}
            <div className="hidden md:flex items-center space-x-1">
              {navItems.map((item) => (
                <Link
                  key={item.id}
                  to={item.path}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all duration-300 ${
                    isActive(item.path) 
                      ? 'bg-gov-emerald-50 dark:bg-gov-emerald-900/20 text-gov-emerald-700 dark:text-gov-emerald-400 shadow-sm shadow-gov-emerald-100 dark:shadow-none' 
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <item.icon className={`w-4 h-4 ${isActive(item.path) ? 'text-gov-emerald-600' : 'text-slate-400 dark:text-slate-500'}`} />
                  {item.label}
                </Link>
              ))}
              <div className="h-8 w-px bg-slate-200 dark:bg-slate-800 mx-4" />
              <button 
                onClick={toggleDarkMode}
                className="p-2.5 text-slate-400 hover:text-gov-emerald-600 hover:bg-gov-emerald-50 dark:hover:bg-slate-800 rounded-xl transition-all relative group"
              >
                {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>
              
              {/* Notifications Dropdown */}
              <div className="relative">
                <button 
                  onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
                  className={`p-2.5 text-slate-400 hover:text-gov-emerald-600 hover:bg-gov-emerald-50 dark:hover:bg-slate-800 rounded-xl transition-all relative group ${isNotificationsOpen ? 'bg-gov-emerald-50 dark:bg-slate-800 text-gov-emerald-600' : ''}`}
                >
                  <Bell className="w-5 h-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-2.5 right-2.5 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-white dark:border-slate-900" />
                  )}
                </button>

                <AnimatePresence>
                  {isNotificationsOpen && (
                    <motion.div 
                      initial={{ opacity: 0, y: 10, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 10, scale: 0.95 }}
                      className="absolute top-full right-0 mt-3 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden z-[60]"
                    >
                      <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center bg-slate-50/50 dark:bg-slate-800/50">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white">Notifications</h4>
                        {unreadCount > 0 && (
                          <button 
                            onClick={handleMarkAllRead}
                            className="text-[10px] font-black text-gov-emerald-600 uppercase tracking-widest hover:text-gov-emerald-700"
                          >
                            Mark all read
                          </button>
                        )}
                      </div>
                      <div className="max-h-[400px] overflow-y-auto">
                        {notifications.length === 0 ? (
                          <div className="p-8 text-center">
                            <Bell className="w-8 h-8 text-slate-200 dark:text-slate-800 mx-auto mb-3" />
                            <p className="text-xs font-bold text-slate-400 dark:text-slate-500">No notifications yet</p>
                          </div>
                        ) : (
                          <div className="divide-y divide-slate-100 dark:divide-slate-800">
                            {notifications.map((n) => (
                              <button 
                                key={n.id}
                                onClick={() => handleNotificationClick(n)}
                                className={`w-full text-left p-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex gap-3 ${!n.read ? 'bg-gov-emerald-50/30 dark:bg-gov-emerald-900/10' : ''}`}
                              >
                                <div className={`w-2 h-2 rounded-full mt-1.5 flex-shrink-0 ${
                                  n.type === 'success' ? 'bg-emerald-500' :
                                  n.type === 'warning' ? 'bg-gov-gold-500' :
                                  n.type === 'error' ? 'bg-red-500' : 'bg-gov-emerald-500'
                                }`} />
                                <div className="space-y-1">
                                  <p className={`text-xs font-bold ${!n.read ? 'text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}>{n.title}</p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-500 leading-relaxed">{n.message}</p>
                                  <p className="text-[9px] font-black text-slate-400 dark:text-slate-600 uppercase tracking-tighter">
                                    {n.createdAt?.toDate ? n.createdAt.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Just now'}
                                  </p>
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              
              <div className="flex items-center gap-3 ml-4 pl-4 border-l border-slate-200 dark:border-slate-800 group relative">
                <div className="flex flex-col items-end mr-1">
                  <p className="text-xs font-bold text-slate-900 dark:text-white leading-none">{userProfile?.displayName}</p>
                  <p className="text-[9px] font-black text-gov-emerald-600 uppercase tracking-widest mt-1">{userProfile?.role}</p>
                </div>
                <div className="w-10 h-10 rounded-2xl bg-gov-emerald-100 dark:bg-gov-emerald-900/30 flex items-center justify-center text-gov-emerald-700 dark:text-gov-emerald-400 font-bold text-sm border-2 border-white dark:border-slate-800 shadow-md overflow-hidden group-hover:scale-105 transition-transform">
                  {userProfile?.photoURL ? (
                    <img src={userProfile.photoURL} alt="User" className="w-full h-full object-cover" />
                  ) : (
                    userProfile?.displayName?.charAt(0) || 'U'
                  )}
                </div>
                
                <div className="absolute top-full right-0 pt-3 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-300 scale-95 group-hover:scale-100">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-2 min-w-[200px]">
                    <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 mb-1">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{userProfile?.displayName}</p>
                      <p className="text-[10px] font-black text-gov-emerald-600 uppercase tracking-widest mt-0.5">{userProfile?.email}</p>
                    </div>
                    <Link to="/dashboard" className="flex items-center gap-3 px-4 py-2.5 text-sm font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl transition-all">
                      <UserIcon className="w-4 h-4" /> My Profile
                    </Link>
                    <Link to="/settings" className="flex items-center gap-3 px-4 py-2.5 text-sm font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl transition-all">
                      <Settings className="w-4 h-4" /> Settings
                    </Link>
                    <button 
                      onClick={() => {
                        logout();
                        navigate('/login');
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 text-sm font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-all mt-1"
                    >
                      <LogOut className="w-4 h-4" /> Sign Out
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Mobile Menu Button */}
            <div className="md:hidden flex items-center gap-4">
              <button className="p-2 text-slate-400 dark:text-slate-500 relative">
                <Bell className="w-6 h-6" />
                <span className="absolute top-2 right-2 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-white dark:border-slate-900" />
              </button>
              <button 
                onClick={() => setIsOpen(!isOpen)} 
                className={`p-2.5 rounded-xl transition-all ${isOpen ? 'bg-slate-900 dark:bg-slate-800 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'}`}
              >
                {isOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Nav */}
        <AnimatePresence>
          {isOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="md:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            >
              <div className="px-4 pt-2 pb-8 space-y-2">
                {navItems.map((item) => (
                  <Link
                    key={item.id}
                    to={item.path}
                    onClick={() => setIsOpen(false)}
                    className={`flex items-center gap-4 w-full px-5 py-4 rounded-2xl text-base font-bold transition-all ${
                      isActive(item.path)
                        ? 'bg-gov-emerald-50 dark:bg-gov-emerald-900/20 text-gov-emerald-700 dark:text-gov-emerald-400 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className={`p-2 rounded-xl ${isActive(item.path) ? 'bg-white dark:bg-slate-800 shadow-sm' : 'bg-slate-100 dark:bg-slate-800'}`}>
                      <item.icon className={`w-5 h-5 ${isActive(item.path) ? 'text-gov-emerald-600' : 'text-slate-400 dark:text-slate-500'}`} />
                    </div>
                    {item.label}
                  </Link>
                ))}
                <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-4 px-5 py-4">
                    <div className="w-12 h-12 rounded-2xl bg-gov-emerald-100 dark:bg-gov-emerald-900/30 flex items-center justify-center text-gov-emerald-700 dark:text-gov-emerald-400 font-bold text-lg border-2 border-white dark:border-slate-800 shadow-md">
                      {userProfile?.photoURL ? (
                        <img src={userProfile.photoURL} alt="User" className="w-full h-full object-cover" />
                      ) : (
                        userProfile?.displayName?.charAt(0) || 'U'
                      )}
                    </div>
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">{userProfile?.displayName}</p>
                      <p className="text-xs font-bold text-gov-emerald-600 uppercase tracking-widest">{userProfile?.role}</p>
                    </div>
                  </div>
                  <button 
                    onClick={() => {
                      logout();
                      navigate('/login');
                    }}
                    className="w-full flex items-center gap-4 px-5 py-4 text-base font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-2xl transition-all"
                  >
                    <div className="p-2 bg-red-100 dark:bg-red-900/30 rounded-xl">
                      <LogOut className="w-5 h-5" />
                    </div>
                    Sign Out
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </nav>
    </div>
  );
};

const ReportForm = () => {
  const { userProfile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { image: initialImage, result: initialResult } = location.state || {};

  const [formData, setFormData] = useState({
    name: userProfile?.displayName || '',
    location: '',
    description: ''
  });
  const [image, setImage] = useState<string | null>(initialImage || null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [detectionResult, setDetectionResult] = useState<DamageType>(initialResult || null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    return () => {
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }
    };
  }, [stream]);

  const startCamera = async () => {
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({ 
        video: { facingMode: 'environment' } 
      });
      setStream(mediaStream);
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }
      setIsCameraOpen(true);
    } catch (err) {
      console.error("Error accessing camera:", err);
    }
  };

  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
      setStream(null);
    }
    setIsCameraOpen(false);
  };

  const capturePhoto = () => {
    if (videoRef.current && canvasRef.current) {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext('2d');
      if (context) {
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg');
        setImage(dataUrl);
        stopCamera();
        simulateAIDetection(dataUrl);
      }
    }
  };

  const handleImageChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const imageData = reader.result as string;
        setImage(imageData);
        simulateAIDetection(imageData);
      };
      reader.readAsDataURL(file);
    }
  };

  const simulateAIDetection = async (imageData: string) => {
    setIsAnalyzing(true);
    setDetectionResult(null);
    
    try {
      const result = await geminiService.detectPothole(imageData);
      setDetectionResult(result.damageType as DamageType);
      setIsAnalyzing(false);
      
      // Navigate to detection result page with full AI data
      navigate('/result', { 
        state: { 
          image: imageData, 
          result: result.damageType,
          aiDescription: result.description,
          aiSeverity: result.severity,
          aiConfidence: result.confidence,
          usedCustomModel: result.usedCustomModel
        } 
      });
    } catch (error) {
      console.error("AI Detection failed:", error);
      setIsAnalyzing(false);
      // Fallback to manual if AI fails
      navigate('/report', { state: { image: imageData } });
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!image || !detectionResult || !userProfile) return;

    setIsSubmitting(true);
    setSubmitError(null);

    const highPriorityIssues: DamageType[] = ['Pothole', 'Water Leakage', 'Public Safety'];
    const mediumPriorityIssues: DamageType[] = ['Crack', 'Street Light'];

    const newComplaintData = {
      name: formData.name,
      location: formData.location,
      description: formData.description,
      image: image,
      severity: (highPriorityIssues.includes(detectionResult) ? 'High' : 
                mediumPriorityIssues.includes(detectionResult) ? 'Medium' : 'Low') as Severity,
      status: 'Pending' as Status,
      damageType: detectionResult,
      date: new Date().toISOString().split('T')[0],
      priorityScore: highPriorityIssues.includes(detectionResult) ? Math.floor(Math.random() * 20) + 80 : 
                     mediumPriorityIssues.includes(detectionResult) ? Math.floor(Math.random() * 30) + 40 : 
                     Math.floor(Math.random() * 30) + 10,
      authorUid: userProfile.uid
    };

    try {
      // Add random lat/lng for visualization since we don't have a real map picker yet
      const lat = 37.7749 + (Math.random() - 0.5) * 0.1;
      const lng = -122.4194 + (Math.random() - 0.5) * 0.1;
      
      await complaintService.createComplaint({ ...newComplaintData, lat, lng });

      setSubmitSuccess(true);
      setTimeout(() => {
        navigate('/public');
      }, 2000);
    } catch (err) {
      console.error("Error submitting complaint:", err);
      setSubmitError("Failed to submit report. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl gov-container py-12 md:py-20">
      <div className="mb-16 text-center max-w-3xl mx-auto space-y-6">
        <motion.div 
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-gov-emerald-50 dark:bg-gov-emerald-900/20 text-gov-emerald-700 dark:text-gov-emerald-400 text-[10px] font-black uppercase tracking-[0.2em] border border-gov-emerald-100 dark:border-gov-emerald-800"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Official Reporting Protocol
        </motion.div>
        <h2 className="gov-section-title">Civic Incident Report</h2>
        <p className="text-slate-500 text-lg font-medium leading-relaxed">
          Report civic infrastructure issues for rapid AI-assisted assessment. 
          Our system automatically categorizes and prioritizes reports for the maintenance teams.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 p-6 md:p-12 rounded-[40px] border border-slate-200 dark:border-slate-800 shadow-sm space-y-10">
          {submitSuccess ? (
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="py-20 text-center space-y-8"
            >
              <div className="w-24 h-24 bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 rounded-3xl flex items-center justify-center mx-auto shadow-xl shadow-emerald-100/50 dark:shadow-none rotate-3">
                <CheckCircle2 className="w-12 h-12" />
              </div>
              <div className="space-y-3">
                <h3 className="text-3xl font-display font-bold text-slate-900 dark:text-white">Report Transmitted</h3>
                <p className="text-slate-500 dark:text-slate-400 font-medium max-w-sm mx-auto">Your report has been successfully logged into the civic database and assigned a priority token.</p>
              </div>
              <button onClick={() => navigate('/public')} className="gov-button-primary px-10">
                View Public Dashboard
              </button>
            </motion.div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-10">
              {submitError && (
                <motion.div 
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="p-5 bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-900/30 rounded-2xl flex items-center gap-4 text-red-700 dark:text-red-400 text-sm font-bold"
                >
                  <AlertTriangle className="w-6 h-6" />
                  {submitError}
                </motion.div>
              )}
              
              <div className="space-y-8">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="space-y-3">
                    <label className="text-xs font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">Reporting Citizen</label>
                    <div className="relative">
                      <UserIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                      <input
                        required
                        type="text"
                        placeholder="Full Name"
                        className="gov-input pl-12 bg-slate-50/50 dark:bg-slate-800/50"
                        value={formData.name}
                        onChange={e => setFormData({...formData, name: e.target.value})}
                      />
                    </div>
                  </div>
                  <div className="space-y-3">
                    <label className="text-xs font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">Incident Location</label>
                    <div className="relative">
                      <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                      <input
                        required
                        type="text"
                        placeholder="Street Address or Landmark"
                        className="gov-input pl-12 bg-slate-50/50 dark:bg-slate-800/50"
                        value={formData.location}
                        onChange={e => setFormData({...formData, location: e.target.value})}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <label className="text-xs font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest ml-1">Detailed Description</label>
                  <textarea
                    required
                    rows={4}
                    placeholder="Please provide specific details about the issue..."
                    className="gov-input bg-slate-50/50 dark:bg-slate-800/50 resize-none"
                    value={formData.description}
                    onChange={e => setFormData({...formData, description: e.target.value})}
                  />
                </div>
              </div>

              <div className="pt-6 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="submit"
                  disabled={isSubmitting || !image}
                  className="gov-button-primary w-full py-5 text-lg shadow-xl shadow-gov-forest-900/20"
                >
                  {isSubmitting ? (
                    <div className="w-6 h-6 border-3 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <FileText className="w-5 h-5" />
                      Submit Official Report
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="lg:col-span-5 space-y-8">
          <div className="gov-card p-8 bg-slate-900 text-white border-none shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-gov-emerald-500/10 rounded-full blur-3xl -mr-16 -mt-16" />
            
            <div className="relative z-10 space-y-8">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-xl">Visual Evidence</h3>
                <div className="px-3 py-1 rounded-lg bg-white/10 border border-white/10 text-[10px] font-black uppercase tracking-widest">
                  AI Diagnostic Ready
                </div>
              </div>

              <div className="aspect-square rounded-3xl bg-slate-800 border-2 border-dashed border-white/10 flex flex-col items-center justify-center relative overflow-hidden group">
                {image ? (
                  <>
                    <img src={image} alt="Evidence" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4">
                      <button onClick={() => fileInputRef.current?.click()} className="p-3 bg-white text-slate-900 rounded-2xl hover:scale-110 transition-transform">
                        <Upload className="w-6 h-6" />
                      </button>
                      <button onClick={startCamera} className="p-3 bg-white text-slate-900 rounded-2xl hover:scale-110 transition-transform">
                        <Camera className="w-6 h-6" />
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="text-center space-y-6 p-8">
                    <div className="w-20 h-20 bg-white/5 rounded-3xl flex items-center justify-center mx-auto border border-white/10">
                      <Camera className="w-10 h-10 text-slate-400" />
                    </div>
                    <div className="space-y-2">
                      <p className="font-bold text-slate-300">No Image Captured</p>
                      <p className="text-xs text-slate-500 font-medium">Upload a photo or use your camera to initiate AI analysis.</p>
                    </div>
                    <div className="flex gap-3 justify-center">
                      <button onClick={() => fileInputRef.current?.click()} className="px-6 py-3 bg-white text-slate-900 rounded-xl font-bold text-xs hover:bg-slate-100 transition-colors">
                        Upload File
                      </button>
                      <button onClick={startCamera} className="px-6 py-3 bg-gov-emerald-600 text-white rounded-xl font-bold text-xs hover:bg-gov-emerald-700 transition-colors">
                        Open Camera
                      </button>
                    </div>
                  </div>
                )}
                
                {isAnalyzing && (
                  <div className="absolute inset-0 bg-slate-900/80 backdrop-blur-sm flex flex-col items-center justify-center space-y-6 z-20">
                    <div className="relative">
                      <div className="w-20 h-20 border-4 border-gov-emerald-500/20 border-t-gov-emerald-500 rounded-full animate-spin" />
                      <Activity className="w-8 h-8 text-gov-emerald-500 absolute top-1/2 left-1/2 -translate-y-1/2 -translate-x-1/2 animate-pulse" />
                    </div>
                    <div className="text-center">
                      <p className="text-lg font-display font-bold text-white">AI Diagnostic in Progress</p>
                      <p className="text-xs text-slate-400 font-bold uppercase tracking-widest mt-1">Analyzing geospatial markers...</p>
                    </div>
                  </div>
                )}
              </div>

              {detectionResult && (
                <motion.div 
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="p-6 rounded-3xl bg-white/5 border border-white/10 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-black text-slate-500 uppercase tracking-widest">Classification</p>
                    <span className="px-3 py-1 rounded-lg bg-gov-emerald-600 text-white text-[10px] font-black uppercase tracking-widest">
                      Verified
                    </span>
                  </div>
                  <p className="text-2xl font-display font-bold text-white">{detectionResult}</p>
                </motion.div>
              )}
            </div>
          </div>

          <div className="gov-card p-8 space-y-6">
            <div className="flex items-center gap-3">
              <div className="bg-gov-gold-500/10 p-2 rounded-lg">
                <ShieldCheck className="w-5 h-5 text-gov-gold-500" />
              </div>
              <h4 className="font-display font-bold text-slate-900 dark:text-white">Reporting Guidelines</h4>
            </div>
            <ul className="space-y-4">
              {[
                'Ensure the image clearly shows the damage.',
                'Provide accurate location details for rapid dispatch.',
                'Include any immediate safety hazards in description.',
                'False reporting is subject to civic penalties.'
              ].map((text, i) => (
                <li key={i} className="flex gap-3 text-sm text-slate-600 dark:text-slate-400 font-medium">
                  <div className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mt-1.5 shrink-0" />
                  {text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Hidden Inputs & Modals */}
      <input 
        type="file" 
        ref={fileInputRef} 
        onChange={handleImageChange} 
        accept="image/*" 
        className="hidden" 
      />
      
      <AnimatePresence>
        {isCameraOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-slate-900/95 backdrop-blur-xl flex items-center justify-center p-4"
          >
            <div className="max-w-2xl w-full space-y-8">
              <div className="flex justify-between items-center text-white">
                <div className="space-y-1">
                  <h3 className="text-2xl font-display font-bold">Live Capture</h3>
                  <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">Civic Evidence Protocol</p>
                </div>
                <button onClick={stopCamera} className="p-3 bg-white/10 hover:bg-white/20 rounded-2xl transition-colors">
                  <X className="w-6 h-6" />
                </button>
              </div>
              
              <div className="aspect-[4/3] bg-black rounded-[40px] overflow-hidden border-4 border-white/10 relative shadow-2xl">
                <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
                <div className="absolute inset-0 border-[20px] border-black/20 pointer-events-none" />
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 border-2 border-dashed border-white/40 rounded-full pointer-events-none" />
              </div>

              <div className="flex justify-center">
                <button 
                  onClick={capturePhoto}
                  className="w-20 h-20 bg-white rounded-full p-2 shadow-2xl hover:scale-110 active:scale-95 transition-all"
                >
                  <div className="w-full h-full border-4 border-slate-900 rounded-full flex items-center justify-center">
                    <div className="w-12 h-12 bg-gov-emerald-600 rounded-full" />
                  </div>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
};

// --- Components ---

// ---------------------------------------------------------------------------
// Leaflet + OpenStreetMap map — no API key needed
// ---------------------------------------------------------------------------

// Dynamically inject Leaflet CSS once
const injectLeafletCSS = (() => {
  let injected = false;
  return () => {
    if (injected) return;
    injected = true;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css';
    document.head.appendChild(link);
  };
})();

// Dynamically load Leaflet JS and resolve with the L global
const loadLeaflet = (): Promise<any> =>
  new Promise((resolve, reject) => {
    if ((window as any).L) { resolve((window as any).L); return; }
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';
    script.onload = () => resolve((window as any).L);
    script.onerror = reject;
    document.head.appendChild(script);
  });

const severityColor = (severity: string) =>
  severity === 'High' ? '#ef4444' : severity === 'Medium' ? '#10b981' : '#059669';

// SVG circle marker factory
const makeIcon = (L: any, color: string) =>
  L.divIcon({
    className: '',
    html: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" fill="${color}" stroke="#fff" stroke-width="2.5"/>
    </svg>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -14],
  });

const MapSection = ({ complaints }: { complaints: Complaint[] }) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);

  // Boot Leaflet once
  useEffect(() => {
    injectLeafletCSS();
    let isMounted = true;

    loadLeaflet().then((L) => {
      if (!isMounted || !mapContainerRef.current || mapInstanceRef.current) return;

      const map = L.map(mapContainerRef.current, { zoomControl: true }).setView(
        [37.7749, -122.4194],
        13
      );
      mapInstanceRef.current = map;

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
    });

    return () => {
      isMounted = false;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // Sync markers whenever complaints change
  useEffect(() => {
    loadLeaflet().then((L) => {
      const map = mapInstanceRef.current;
      if (!map) return;

      // Remove old markers
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];

      complaints.forEach((c) => {
        if (c.lat == null || c.lng == null) return;

        const icon = makeIcon(L, severityColor(c.severity));
        const marker = L.marker([c.lat, c.lng], { icon }).addTo(map);

        const severityBadge =
          c.severity === 'High'
            ? 'background:#ef4444'
            : c.severity === 'Medium'
            ? 'background:#10b981'
            : 'background:#059669';

        marker.bindPopup(`
          <div style="min-width:200px;font-family:inherit">
            ${c.image ? `<img src="${c.image}" referrerpolicy="no-referrer"
              style="width:100%;height:110px;object-fit:cover;border-radius:8px;margin-bottom:8px"/>` : ''}
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">
              <strong style="font-size:13px;color:#0f172a">${c.damageType}</strong>
              <span style="font-size:9px;font-weight:900;letter-spacing:.1em;text-transform:uppercase;
                color:#fff;padding:2px 6px;border-radius:4px;${severityBadge}">${c.severity}</span>
            </div>
            <div style="font-size:11px;color:#64748b;margin-bottom:6px">📍 ${c.location}</div>
            <div style="display:flex;justify-content:space-between;border-top:1px solid #f1f5f9;padding-top:6px">
              <span style="font-size:10px;font-weight:700;color:${c.status === 'Resolved' ? '#059669' : '#b45309'};
                background:${c.status === 'Resolved' ? '#d1fae5' : '#fef3c7'};
                padding:2px 6px;border-radius:4px">${c.status}</span>
              <span style="font-size:10px;color:#94a3b8">${c.date}</span>
            </div>
          </div>
        `);

        markersRef.current.push(marker);
      });

      // Fit map to markers if any exist
      if (markersRef.current.length > 0) {
        const group = L.featureGroup(markersRef.current);
        map.fitBounds(group.getBounds().pad(0.2));
      }
    });
  }, [complaints]);

  return (
    <div
      ref={mapContainerRef}
      style={{ height: '600px', width: '100%', borderRadius: '1.5rem', overflow: 'hidden' }}
    />
  );
};

const LiveMapPage = ({ complaints }: { complaints: Complaint[] }) => (
  <div className="max-w-7xl mx-auto px-4 py-16 space-y-12">
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-gov-forest-600 dark:text-gov-forest-400 font-bold text-xs uppercase tracking-widest">
        <MapIcon className="w-4 h-4" />
        Geospatial Infrastructure Intelligence
      </div>
      <h2 className="text-4xl font-display font-bold text-slate-900 dark:text-white">Live Infrastructure Map</h2>
      <p className="text-slate-500 dark:text-slate-400 font-medium max-w-2xl">
        Real-time visualization of reported road damage across the city. 
        Click on markers to view detailed diagnostic data and status updates.
      </p>
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
      <div className="lg:col-span-3">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-[32px] border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden h-[600px]">
          <MapSection complaints={complaints} />
        </div>
      </div>
      <div className="space-y-6">
        <div className="gov-card p-8 bg-slate-900 text-white relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-gov-emerald-500/10 blur-3xl rounded-full" />
          <h3 className="text-xs font-black uppercase tracking-[0.2em] text-slate-400 mb-8">Map Legend</h3>
          <div className="space-y-6">
            {[
              { label: 'High Severity', color: 'bg-red-500', desc: 'Immediate attention required' },
              { label: 'Medium Severity', color: 'bg-gov-emerald-500', desc: 'Scheduled maintenance' },
              { label: 'Low Severity', color: 'bg-slate-500', desc: 'Monitoring active' },
            ].map((item, i) => (
              <div key={i} className="flex items-start gap-4">
                <div className={`w-3 h-3 rounded-full mt-1 ${item.color} shadow-[0_0_10px_rgba(255,255,255,0.2)]`} />
                <div>
                  <p className="text-sm font-bold">{item.label}</p>
                  <p className="text-[10px] text-slate-400 font-medium leading-tight mt-1">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="gov-card p-8">
          <h3 className="text-xs font-black uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400 mb-8">Quick Stats</h3>
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <span className="text-sm font-bold text-slate-600 dark:text-slate-400">Active Markers</span>
              <span className="text-lg font-black text-slate-900 dark:text-white">{complaints.length}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm font-bold text-slate-600 dark:text-slate-400">Pending Repairs</span>
              <span className="text-lg font-black text-gov-gold-600">{complaints.filter(c => c.status === 'Pending').length}</span>
            </div>
            <div className="space-y-2">
              <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-gov-emerald-600 rounded-full" 
                  style={{ width: `${(complaints.filter(c => c.status === 'Resolved').length / complaints.length) * 100}%` }}
                />
              </div>
              <p className="text-[10px] font-bold text-slate-400 text-center uppercase tracking-widest">
                {Math.round((complaints.filter(c => c.status === 'Resolved').length / (complaints.length || 1)) * 100)}% Resolution Rate
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
);

const Dashboard = ({ complaints, onUpdateStatus }: { complaints: Complaint[], onUpdateStatus: (id: string, status: Status) => void }) => {
  const [filter, setFilter] = useState<Status | 'All'>('All');

  const filteredComplaints = filter === 'All' 
    ? complaints 
    : complaints.filter(c => c.status === filter);

  return (
    <div className="max-w-7xl mx-auto px-4 py-16">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-8 mb-12">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-gov-forest-600 dark:text-gov-forest-400 font-bold text-xs uppercase tracking-widest">
            <Layers className="w-4 h-4" />
            Civic Dashboard Feed
          </div>
          <h2 className="text-4xl font-display font-bold text-slate-900 dark:text-white">Public Dashboard</h2>
          <p className="text-slate-500 dark:text-slate-400 font-medium">Real-time transparency into civic maintenance and civic safety.</p>
        </div>
        
        <div className="flex bg-slate-100 dark:bg-slate-800 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-inner">
          {['All', 'Pending', 'Resolved'].map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f as any)}
              className={`px-6 md:px-8 py-2.5 rounded-xl text-sm font-bold transition-all ${
                filter === f 
                  ? 'bg-white dark:bg-slate-700 text-gov-emerald-700 dark:text-gov-emerald-400 shadow-sm' 
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10">
        {filteredComplaints.map((complaint) => (
          <motion.div
            layout
            key={complaint.id}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="gov-card group overflow-hidden flex flex-col"
          >
            <div className="relative aspect-[16/10] overflow-hidden">
              <img 
                src={complaint.image} 
                alt={complaint.damageType || 'Road damage'} 
                className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-900/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
              
              <div className="absolute top-4 left-4">
                <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest shadow-lg backdrop-blur-md border border-white/20 ${
                  complaint.status === 'Resolved' ? 'bg-emerald-500/90 text-white' : 'bg-gov-gold-500/90 text-white'
                }`}>
                  {complaint.status === 'Resolved' ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                  {complaint.status}
                </div>
              </div>

              <div className="absolute top-4 right-4">
                <span className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest shadow-lg backdrop-blur-md border border-white/20 ${
                  complaint.severity === 'High' ? 'bg-red-500/90 text-white' :
                  complaint.severity === 'Medium' ? 'bg-gov-emerald-500/90 text-white' :
                  'bg-slate-500/90 text-white'
                }`}>
                  {complaint.severity} Severity
                </span>
              </div>
            </div>

            <div className="p-8 flex-grow flex flex-col space-y-6">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-gov-emerald-600 dark:text-gov-emerald-400 font-bold text-[10px] uppercase tracking-widest">
                  <Calendar className="w-3 h-3" />
                  Reported {complaint.date}
                </div>
                <h3 className="font-display font-bold text-2xl text-slate-900 dark:text-white">{complaint.damageType}</h3>
                <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-sm font-medium">
                  <div className="bg-slate-100 dark:bg-slate-800 p-1.5 rounded-lg">
                    <MapPin className="w-4 h-4 text-gov-emerald-600" />
                  </div>
                  {complaint.location}
                </div>
              </div>

              <p className="text-slate-600 dark:text-slate-400 text-sm leading-relaxed font-medium line-clamp-3">
                {complaint.description}
              </p>

              <div className="pt-6 mt-auto border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 font-bold text-[10px] border border-slate-200 dark:border-slate-700">
                    {complaint.name.split(' ').map(n => n[0]).join('')}
                  </div>
                  <div className="text-xs">
                    <p className="font-bold text-slate-900 dark:text-white">{complaint.name}</p>
                    <p className="text-slate-400 dark:text-slate-500">Verified Citizen</p>
                  </div>
                </div>
                <button className="w-10 h-10 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-400 dark:text-slate-500 hover:bg-gov-emerald-50 dark:hover:bg-gov-emerald-900/20 hover:text-gov-emerald-600 dark:hover:text-gov-emerald-400 transition-all flex items-center justify-center border border-slate-200 dark:border-slate-700">
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      {filteredComplaints.length === 0 && (
        <div className="text-center py-32 bg-white dark:bg-slate-900 rounded-[40px] border-2 border-dashed border-slate-200 dark:border-slate-800">
          <div className="w-24 h-24 bg-slate-50 dark:bg-slate-800 rounded-3xl flex items-center justify-center mx-auto mb-8 shadow-inner">
            <Search className="w-10 h-10 text-slate-300 dark:text-slate-600" />
          </div>
          <h3 className="text-2xl font-display font-bold text-slate-900 dark:text-white">No reports found</h3>
          <p className="text-slate-500 dark:text-slate-400 font-medium mt-2">Try adjusting your filters or search criteria.</p>
        </div>
      )}
    </div>
  );
};

// --- Main App ---

const LoginPage = () => {
  const { login, loginWithEmail, signupWithEmail } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [isSignUp, setIsSignUp] = useState(location.pathname === '/signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setIsSignUp(location.pathname === '/signup');
  }, [location.pathname]);

  const handleAuth = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      if (isSignUp) {
        await signupWithEmail(email, password, name);
        navigate('/report');
      } else {
        await loginWithEmail(email, password);
        navigate('/report');
      }
    } catch (err: any) {
      setError(err.message || "Authentication failed. Please check your credentials.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    try {
      await login();
      navigate('/report');
    } catch (err: any) {
      setError(err.message || "Google login failed.");
    }
  };

  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 flex flex-col md:flex-row overflow-hidden">
      {/* Left Side: Branding & Visuals */}
      <div className="hidden md:flex md:w-1/2 bg-slate-900 relative items-center justify-center p-12 overflow-hidden">
        <div className="absolute inset-0 opacity-20">
          <div className="absolute top-0 left-0 w-full h-full bg-[radial-gradient(circle_at_50%_50%,_rgba(21,128,61,0.3)_0%,_transparent_70%)]" />
          <div className="absolute bottom-0 right-0 w-full h-full bg-[radial-gradient(circle_at_80%_80%,_rgba(16,185,129,0.2)_0%,_transparent_60%)]" />
          <div className="grid grid-cols-12 h-full w-full opacity-10">
            {Array.from({ length: 144 }).map((_, i) => (
              <div key={i} className="border border-white/20" />
            ))}
          </div>
        </div>

        <div className="relative z-10 max-w-lg space-y-12">
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center gap-4"
          >
            <div className="bg-gov-forest-900 p-3 rounded-2xl shadow-2xl shadow-gov-forest-900/50">
              <Activity className="w-10 h-10 text-white" />
            </div>
            <div>
              <h1 className="text-4xl font-display font-bold text-white tracking-tight">CivicSmart AI</h1>
              <p className="text-gov-emerald-400 font-bold uppercase tracking-widest text-[10px]">Civic Management Portal</p>
            </div>
          </motion.div>

          <div className="space-y-8">
            <motion.h2 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="text-5xl font-display font-bold text-white leading-tight"
            >
              Building Resilient Cities Through <span className="text-gov-forest-500 italic">AI Intelligence</span>
            </motion.h2>
            <motion.p 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="text-slate-400 text-lg font-medium leading-relaxed"
            >
              Empowering citizens to report infrastructure issues and providing civic authorities with real-time diagnostic data for rapid response.
            </motion.p>
          </div>

          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="grid grid-cols-2 gap-6"
          >
            <div className="p-6 bg-white/5 border border-white/10 rounded-3xl backdrop-blur-md">
              <div className="bg-gov-forest-600/20 p-2 rounded-lg w-fit mb-4">
                <ShieldCheck className="w-6 h-6 text-gov-forest-400" />
              </div>
              <p className="text-white font-bold text-lg">99.9%</p>
              <p className="text-slate-500 text-xs font-bold uppercase tracking-wider">Uptime Reliability</p>
            </div>
            <div className="p-6 bg-white/5 border border-white/10 rounded-3xl backdrop-blur-md">
              <div className="bg-emerald-600/20 p-2 rounded-lg w-fit mb-4">
                <Clock className="w-6 h-6 text-emerald-400" />
              </div>
              <p className="text-white font-bold text-lg">2.4hr</p>
              <p className="text-slate-500 text-xs font-bold uppercase tracking-wider">Avg. Response Time</p>
            </div>
          </motion.div>
        </div>

        {/* Floating Elements */}
        <motion.div 
          animate={{ y: [0, -20, 0] }}
          transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
          className="absolute top-20 right-20 w-32 h-32 bg-gov-forest-600/10 rounded-full blur-3xl"
        />
        <motion.div 
          animate={{ y: [0, 20, 0] }}
          transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
          className="absolute bottom-20 left-20 w-48 h-48 bg-emerald-600/10 rounded-full blur-3xl"
        />
      </div>

      {/* Right Side: Login Form */}
      <div className="w-full md:w-1/2 flex items-center justify-center p-8 md:p-16 bg-slate-50 dark:bg-slate-950">
        <div className="max-w-md w-full space-y-10">
          <div className="space-y-4">
            <div className="md:hidden flex items-center gap-3 mb-8">
              <div className="bg-gov-forest-900 p-2 rounded-xl">
                <Activity className="w-6 h-6 text-white" />
              </div>
              <span className="text-xl font-display font-bold text-slate-900 dark:text-white">CivicSmart AI</span>
            </div>
            <h2 className="text-4xl font-display font-bold text-slate-900 dark:text-white tracking-tight">
              {isSignUp ? 'Create your account' : 'Welcome back'}
            </h2>
            <p className="text-slate-500 dark:text-slate-400 font-medium">
              {isSignUp 
                ? 'Join thousands of citizens helping build a smarter, safer city.' 
                : 'Access your civic dashboard and track your reports.'}
            </p>
          </div>

          <div className="space-y-6">
            {error && (
              <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-900/30 rounded-xl flex items-center gap-3 text-red-600 dark:text-red-400 text-sm font-bold">
                <AlertTriangle className="w-5 h-5" />
                {error}
              </div>
            )}

            <form onSubmit={handleAuth} className="space-y-4">
              {isSignUp && (
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Full Name</label>
                  <div className="relative">
                    <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                    <input
                      required
                      type="text"
                      placeholder="John Doe"
                      className="gov-input pl-11"
                      value={name}
                      onChange={e => setName(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">Email Address</label>
                <div className="relative">
                  <FileText className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                  <input
                    required
                    type="email"
                    placeholder="name@example.com"
                    className="gov-input pl-11"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">Password</label>
                <div className="relative">
                  <ShieldCheck className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                  <input
                    required
                    type="password"
                    placeholder="••••••••"
                    className="gov-input pl-11"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="gov-button-primary w-full py-4"
              >
                {isSubmitting ? (
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    {isSignUp ? 'Create Account' : 'Sign In'}
                    <ArrowRight className="w-5 h-5" />
                  </>
                )}
              </button>
            </form>

            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200 dark:border-slate-800" />
              </div>
              <div className="relative flex justify-center text-xs font-bold uppercase tracking-widest">
                <span className="bg-slate-50 dark:bg-slate-950 px-4 text-slate-400">Or continue with</span>
              </div>
            </div>

            <button 
              type="button"
              onClick={handleGoogleLogin}
              className="w-full py-4 bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-800 rounded-2xl font-bold text-slate-700 dark:text-slate-200 hover:border-gov-forest-500 hover:text-gov-forest-700 transition-all flex items-center justify-center gap-3 shadow-sm group relative overflow-hidden"
            >
              <div className="absolute inset-0 bg-gov-forest-50 dark:bg-gov-forest-900/20 translate-y-full group-hover:translate-y-0 transition-transform duration-300" />
              <div className="relative flex items-center gap-3">
                <img src="https://www.google.com/favicon.ico" alt="Google" className="w-5 h-5" />
                Google
              </div>
            </button>
          </div>

          <div className="text-center pt-8">
            <button 
              onClick={() => {
                setIsSignUp(!isSignUp);
                navigate(isSignUp ? '/login' : '/signup');
              }}
              className="text-sm font-bold text-slate-500 dark:text-slate-400 hover:text-gov-forest-700 dark:hover:text-gov-forest-400 transition-colors"
            >
              {isSignUp 
                ? 'Already have an account? Sign in' 
                : "Don't have an account? Sign up"}
            </button>
          </div>

          <div className="pt-12 flex flex-col items-center gap-4">
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-[0.2em]">
              Civic Security Protocol v4.2
            </p>
            <div className="flex gap-6">
              <div className="w-8 h-8 rounded-lg bg-slate-200/50 flex items-center justify-center grayscale opacity-50">
                <ShieldCheck className="w-4 h-4 text-slate-400" />
              </div>
              <div className="w-8 h-8 rounded-lg bg-slate-200/50 flex items-center justify-center grayscale opacity-50">
                <Activity className="w-4 h-4 text-slate-400" />
              </div>
              <div className="w-8 h-8 rounded-lg bg-slate-200/50 flex items-center justify-center grayscale opacity-50">
                <MapIcon className="w-4 h-4 text-slate-400" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};


const DetectionResultPage = () => {
  const { userProfile } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { image, result, aiDescription, aiSeverity, aiConfidence, usedCustomModel } = location.state || {};
  const [isAutoRaising, setIsAutoRaising] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const [isRaised, setIsRaised] = useState(false);
  const [reportId, setReportId] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(true);

  useEffect(() => {
    // Simulate a brief "Verification" step before starting countdown
    const verifyTimer = setTimeout(() => setIsVerifying(false), 1000);
    return () => clearTimeout(verifyTimer);
  }, []);

  useEffect(() => {
    if (result === 'Pothole' && !isRaised && !isVerifying) {
      const timer = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            handleAutoRaise();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [result, isRaised, isVerifying]);

  const handleAutoRaise = async () => {
    if (!image || !result || !userProfile || isRaised) return;
    
    setIsAutoRaising(true);
    try {
      let lat = 37.7749;
      let lng = -122.4194;
      
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 5000 });
        });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      } catch (e) {
        console.warn("Geolocation failed, using default coordinates");
      }

      const newComplaintData = {
        name: userProfile.displayName,
        location: "Auto-detected via GPS",
        description: aiDescription || `AI-Verified ${result} detected. Confidence: ${Math.round((aiConfidence || 0) * 100)}%.`,
        image: image,
        severity: (aiSeverity || 'Medium') as Severity,
        status: 'Pending' as Status,
        damageType: result as DamageType,
        date: new Date().toISOString().split('T')[0],
        priorityScore: Math.round((aiConfidence || 0) * 100),
        authorUid: userProfile.uid,
        lat,
        lng
      };

      const created = await complaintService.createComplaint(newComplaintData);
      setReportId(created.id);
      setIsRaised(true);
    } catch (error) {
      console.error("Auto-raise failed:", error);
    } finally {
      setIsAutoRaising(false);
    }
  };

  if (!image || !result) {
    return <Navigate to="/report" />;
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-12 md:py-20 px-4">
      <div className="max-w-7xl gov-container">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-12 gap-6">
          <div className="flex items-center gap-5">
            <div className="bg-gov-forest-900 p-4 rounded-[24px] shadow-2xl shadow-gov-forest-900/20 rotate-[-4deg]">
              <ShieldCheck className="w-10 h-10 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="px-2 py-0.5 rounded-md bg-gov-emerald-100 dark:bg-gov-emerald-900/30 text-gov-emerald-700 dark:text-gov-emerald-400 text-[9px] font-black uppercase tracking-widest">
                  {usedCustomModel ? 'Custom AI Model v1.0' : 'Protocol v4.2'}
                </span>
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              </div>
              <h1 className="text-4xl font-display font-bold text-slate-900 dark:text-white tracking-tight">Diagnostic Analysis</h1>
              <p className="text-slate-500 dark:text-slate-400 font-medium">
                {usedCustomModel ? 'Custom AI Pothole Detection' : 'Civic Infrastructure Verification & Auto-Dispatch'}
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-8 bg-white dark:bg-slate-900 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="text-right">
              <p className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-1">AI Confidence</p>
              <div className="flex items-center gap-3">
                <div className="w-24 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <motion.div 
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.round((aiConfidence || 0) * 100)}%` }}
                    className="h-full bg-gov-emerald-500"
                  />
                </div>
                <p className="text-gov-forest-900 dark:text-gov-forest-400 font-black text-sm">{Math.round((aiConfidence || 0) * 100)}%</p>
              </div>
            </div>
            <div className="h-10 w-px bg-slate-100 dark:bg-slate-800" />
            <div className="text-right">
              <p className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-1">Severity</p>
              <p className={`font-black text-sm uppercase tracking-wider ${
                aiSeverity === 'High' ? 'text-red-600' : aiSeverity === 'Medium' ? 'text-gov-gold-500' : 'text-gov-emerald-600'
              }`}>
                {aiSeverity || 'Calculating...'}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          {/* Left: Visual Evidence */}
          <div className="lg:col-span-8 space-y-8">
            <div className="bg-white dark:bg-slate-900 rounded-[40px] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden relative group">
              <div className="aspect-[16/10] relative">
                <img src={image} alt="Detection" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                
                {/* Scanning Overlay */}
                {isVerifying && (
                  <motion.div 
                    initial={{ top: '0%' }}
                    animate={{ top: '100%' }}
                    transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                    className="absolute left-0 right-0 h-[2px] bg-gov-emerald-400 shadow-[0_0_20px_rgba(16,185,129,1)] z-10"
                  />
                )}

                {/* AI Bounding Box Simulation */}
                {!isVerifying && result !== 'None' && (
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="absolute inset-0 flex items-center justify-center p-16"
                  >
                    <div className={`w-full h-full border-4 border-dashed rounded-[40px] flex items-start justify-start p-6 ${
                      ['Pothole', 'Water Leakage'].includes(result) ? 'border-red-500/60 bg-red-500/5' : 'border-gov-emerald-500/60 bg-gov-emerald-500/5'
                    }`}>
                      <div className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-[0.2em] text-white shadow-xl ${
                        ['Pothole', 'Water Leakage'].includes(result) ? 'bg-red-600' : 'bg-gov-emerald-600'
                      }`}>
                        {result} Detected
                      </div>
                    </div>
                  </motion.div>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-slate-900/80 via-transparent to-transparent" />
                
                {/* Auto-Raise Banner */}
                {result === 'Pothole' && !isRaised && !isVerifying && (
                  <div className="absolute bottom-8 left-8 right-8">
                    <motion.div 
                      initial={{ y: 20, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      className="bg-red-600/95 backdrop-blur-xl text-white p-8 rounded-[32px] shadow-2xl flex flex-col md:flex-row items-center justify-between gap-6 border border-white/10"
                    >
                      <div className="flex items-center gap-6">
                        <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center shrink-0">
                          <AlertTriangle className="w-10 h-10" />
                        </div>
                        <div className="space-y-1">
                          <p className="font-display font-bold text-xl">Emergency Protocol Initiated</p>
                          <p className="text-sm text-white/80 font-medium">Auto-raising civic complaint in <span className="text-white font-black text-lg">{countdown}s</span>...</p>
                        </div>
                      </div>
                      <div className="flex gap-4 w-full md:w-auto">
                        <button 
                          onClick={() => {
                            setCountdown(0);
                            setIsRaised(true); 
                          }}
                          className="flex-1 md:flex-none px-8 py-4 bg-white text-red-600 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-red-50 transition-all shadow-lg"
                        >
                          Cancel Protocol
                        </button>
                        <button 
                          onClick={handleAutoRaise}
                          className="flex-1 md:flex-none px-8 py-4 bg-red-700 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-red-800 transition-all border border-white/10 shadow-lg"
                        >
                          Raise Now
                        </button>
                      </div>
                    </motion.div>
                  </div>
                )}

                {isRaised && (
                  <div className="absolute bottom-8 left-8 right-8">
                    <motion.div 
                      initial={{ y: 20, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      className="bg-emerald-600/95 backdrop-blur-xl text-white p-8 rounded-[32px] shadow-2xl flex items-center justify-between border border-white/10"
                    >
                      <div className="flex items-center gap-6">
                        <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center">
                          <CheckCircle2 className="w-10 h-10" />
                        </div>
                        <div className="space-y-1">
                          <p className="font-display font-bold text-xl">Complaint Successfully Raised</p>
                          <p className="text-sm text-white/80 font-medium tracking-tight">Reference ID: <span className="font-mono font-bold">{reportId || 'PENDING...'}</span></p>
                        </div>
                      </div>
                      <button 
                        onClick={() => navigate('/public')}
                        className="px-8 py-4 bg-white text-emerald-600 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-emerald-50 transition-all shadow-lg"
                      >
                        Track Status
                      </button>
                    </motion.div>
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="gov-card p-8 space-y-6">
                <div className="flex items-center gap-3">
                  <div className="bg-gov-emerald-50 dark:bg-gov-emerald-900/20 p-2 rounded-lg">
                    <Activity className="w-5 h-5 text-gov-emerald-600 dark:text-gov-emerald-400" />
                  </div>
                  <h3 className="font-display font-bold text-xl text-slate-900 dark:text-white">AI Narrative</h3>
                </div>
                <p className="text-slate-600 dark:text-slate-400 font-medium leading-relaxed italic">
                  "{aiDescription || "Diagnostic engine analyzing visual markers for structural integrity assessment..."}"
                </p>
              </div>

              <div className="gov-card p-8 space-y-6">
                <div className="flex items-center gap-3">
                  <div className="bg-gov-gold-50 p-2 rounded-lg">
                    <MapPin className="w-5 h-5 text-gov-gold-500" />
                  </div>
                  <h3 className="font-display font-bold text-xl text-slate-900">Geospatial Data</h3>
                </div>
                <div className="space-y-4">
                  <div className="flex justify-between items-center p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Latitude</span>
                    <span className="font-mono font-bold text-slate-900">37.7749° N</span>
                  </div>
                  <div className="flex justify-between items-center p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Longitude</span>
                    <span className="font-mono font-bold text-slate-900">122.4194° W</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Metadata & Actions */}
          <div className="lg:col-span-4 space-y-8">
            <div className="gov-card p-8 space-y-8">
              <div className="space-y-2">
                <h3 className="font-display font-bold text-2xl text-slate-900">System Metadata</h3>
                <p className="text-slate-500 text-sm font-medium">Technical specifications of the analysis.</p>
              </div>

              <div className="space-y-4">
                {[
                  { label: 'Detection Type', value: result, icon: Layers, color: 'text-gov-emerald-600' },
                  { label: 'Verification Status', value: isVerifying ? 'Processing' : 'Verified', icon: ShieldCheck, color: 'text-emerald-600' },
                  { label: 'Reporting Agency', value: 'CivicSmart AI', icon: Activity, color: 'text-gov-forest-600' },
                  { label: 'Timestamp', value: new Date().toLocaleTimeString(), icon: Clock, color: 'text-slate-600' },
                ].map((item, i) => (
                  <div key={i} className="flex items-center justify-between p-4 rounded-2xl bg-slate-50 border border-slate-100">
                    <div className="flex items-center gap-3">
                      <item.icon className={`w-4 h-4 ${item.color}`} />
                      <span className="text-xs font-bold text-slate-500">{item.label}</span>
                    </div>
                    <span className="text-sm font-black text-slate-900">{item.value}</span>
                  </div>
                ))}
              </div>

              {!isRaised && !isVerifying && (
                <div className="pt-4 space-y-4">
                  <button 
                    onClick={handleAutoRaise}
                    disabled={isAutoRaising}
                    className="gov-button-primary w-full py-4 shadow-xl shadow-gov-forest-900/20"
                  >
                    {isAutoRaising ? (
                      <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <FileText className="w-5 h-5" />
                        Manual Verification
                      </>
                    )}
                  </button>
                  <button 
                    onClick={() => navigate('/report')}
                    className="gov-button-secondary w-full py-4"
                  >
                    Discard Analysis
                  </button>
                </div>
              )}
            </div>

            <div className="gov-card p-8 bg-gov-forest-900 text-white relative overflow-hidden">
              <div className="absolute top-0 right-0 w-24 h-24 bg-white/5 rounded-full -mr-12 -mt-12" />
              <div className="relative z-10 space-y-6">
                <div className="flex items-center gap-3">
                  <Activity className="w-6 h-6 text-gov-emerald-400" />
                  <h4 className="font-display font-bold text-xl">Next Steps</h4>
                </div>
                <p className="text-slate-400 text-sm leading-relaxed">
                  Once a complaint is raised, it enters the civic maintenance queue. You can track progress in your profile dashboard.
                </p>
                <div className="pt-4">
                  <div className="flex items-center gap-3 p-4 rounded-2xl bg-white/5 border border-white/10">
                    <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-300">Team Alpha Dispatched</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const AppContent = () => {
  const { user, loading, userProfile } = useAuth();
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isDataLoading, setIsDataLoading] = useState(true);

  useEffect(() => {
    if (!user) return;

    const unsubscribeComplaints = complaintService.subscribeToComplaints((fetchedComplaints) => {
      // Sort by date descending
      setComplaints(fetchedComplaints.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
      setIsDataLoading(false);
    });

    const unsubscribeNotifications = notificationService.subscribeToUserNotifications(user.uid, (fetchedNotifications) => {
      setNotifications(fetchedNotifications);
    });

    return () => {
      unsubscribeComplaints();
      unsubscribeNotifications();
    };
  }, [user]);

  const updateComplaintStatus = async (id: string, status: Status) => {
    try {
      await complaintService.updateComplaintStatus(id, status);
      
      // Find the complaint to get the authorUid
      const complaint = complaints.find(c => c.id === id);
      if (complaint) {
        await notificationService.createNotification({
          userId: complaint.authorUid,
          title: 'Report Status Updated',
          message: `Your report for "${complaint.damageType}" at ${complaint.location} is now ${status}.`,
          type: status === 'Resolved' ? 'success' : 'info',
          read: false,
          relatedComplaintId: id
        });
      }
    } catch (error) {
      console.error("Error updating status:", error);
    }
  };

  const deleteComplaint = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this report? This action cannot be undone.')) return;
    try {
      await complaintService.deleteComplaint(id);
    } catch (error) {
      console.error("Error deleting complaint:", error);
    }
  };

  const updateComplaint = async (id: string, updates: Partial<Complaint>) => {
    try {
      await complaintService.updateComplaint(id, updates);
    } catch (error) {
      console.error("Error updating complaint:", error);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-gov-forest-200 dark:border-gov-forest-800 border-t-gov-forest-700 rounded-full animate-spin" />
          <p className="text-gov-forest-700 dark:text-gov-forest-400 font-bold text-sm animate-pulse">Authenticating...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      {user && <Navbar notifications={notifications} />}
      
      <main className="flex-grow">
        <AnimatePresence mode="wait">
          <Routes>
            <Route path="/login" element={!user ? <LoginPage /> : <Navigate to="/report" />} />
            <Route path="/signup" element={!user ? <LoginPage /> : <Navigate to="/report" />} />
            
            <Route path="/report" element={user ? <ReportForm /> : <Navigate to="/login" />} />
            <Route path="/result" element={user ? <DetectionResultPage /> : <Navigate to="/login" />} />
            <Route path="/map" element={user ? <LiveMapPage complaints={complaints} /> : <Navigate to="/login" />} />
            <Route path="/public" element={user ? <Dashboard complaints={complaints} onUpdateStatus={updateComplaintStatus} /> : <Navigate to="/login" />} />
            
            <Route path="/" element={<Navigate to={user ? "/report" : "/login"} />} />
          </Routes>
        </AnimatePresence>
      </main>

      {user && (
        <footer className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row justify-between items-center gap-8">
              <div className="flex items-center gap-2">
                <div className="bg-gov-forest-700 p-1 rounded-lg">
                  <Activity className="w-5 h-5 text-white" />
                </div>
                <span className="text-lg font-display font-bold tracking-tight text-slate-900 dark:text-white">CivicSmart AI</span>
              </div>
              
              <div className="flex gap-8 text-sm font-medium text-slate-500 dark:text-slate-400">
                <a href="#" className="hover:text-gov-forest-600 dark:hover:text-gov-forest-400 transition-colors">Privacy Policy</a>
                <a href="#" className="hover:text-gov-forest-600 dark:hover:text-gov-forest-400 transition-colors">Terms of Service</a>
                <a href="#" className="hover:text-gov-forest-600 dark:hover:text-gov-forest-400 transition-colors">Contact Support</a>
              </div>
              
              <p className="text-sm text-slate-400 dark:text-slate-500">
                © 2024 CivicSmart AI. Empowering communities through technology.
              </p>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Router>
          <AppContent />
        </Router>
      </AuthProvider>
    </ThemeProvider>
  );
}
