/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  Music, 
  Play, 
  Pause, 
  SkipForward, 
  SkipBack, 
  Upload, 
  Star, 
  Heart, 
  User, 
  LogOut, 
  Plus, 
  Trash2, 
  Mic2,
  Volume2,
  Info,
  Search,
  Send,
  Video,
  Loader2,
  ExternalLink,
  Share2,
  Check,
  Sparkles,
  Quote
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut, 
  User as FirebaseUser 
} from 'firebase/auth';
import { 
  collection, 
  addDoc, 
  query, 
  orderBy, 
  onSnapshot, 
  doc, 
  getDoc, 
  setDoc, 
  deleteDoc,
  serverTimestamp,
  Timestamp,
  getDocFromServer,
  updateDoc,
  runTransaction
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { GoogleGenAI } from "@google/genai";
import { auth, db, storage } from './firebase';
import { generateMCIntroduction, MCIntroduction } from './services/geminiService';
import { cn } from './lib/utils';

// --- Error Handling ---
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean, error: Error | null }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("ErrorBoundary caught an error", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      let message = "Something went wrong.";
      try {
        const parsed = JSON.parse(this.state.error?.message || "");
        if (parsed.error) message = `Database Error: ${parsed.error}`;
      } catch {
        message = this.state.error?.message || message;
      }

      return (
        <div className="min-h-screen bg-black flex items-center justify-center p-12 text-center">
          <div className="luxury-glass p-12 rounded-[40px] border-red-500/20 max-w-xl space-y-8">
            <div className="w-20 h-20 gold-border rounded-full flex items-center justify-center mx-auto">
              <Info className="text-red-500" size={32} />
            </div>
            <h1 className="text-4xl font-display uppercase tracking-tighter">Performance Interrupted</h1>
            <p className="text-xl font-serif italic text-white/60">{message}</p>
            <button 
              onClick={() => window.location.reload()}
              className="px-10 py-4 bg-white text-black text-[10px] uppercase font-black tracking-[0.3em] hover:bg-zinc-200 transition-all rounded-full"
            >
              Restart Show
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

// --- Types ---
declare global {
  interface Window {
    aistudio?: {
      hasSelectedApiKey: () => Promise<boolean>;
      openSelectKey: () => Promise<void>;
    };
  }
}

interface Song {
  id: string;
  title: string;
  artist: string;
  audioUrl: string;
  description?: string;
  story?: string;
  createdAt: Timestamp;
  userId: string;
  averageRating?: number;
  ratingCount?: number;
}

interface SongRating {
  rating: number;
  userId: string;
  createdAt: Timestamp;
}

interface UserProfile {
  role: 'admin' | 'fan';
  email: string;
}

// --- Components ---

const GoldRecord = ({ isPlaying, audioData }: { isPlaying: boolean, audioData?: Uint8Array }) => {
  // Calculate average frequency for the pulse effect
  const avgFreq = audioData && audioData.length > 0 
    ? audioData.reduce((acc, val) => acc + val, 0) / audioData.length 
    : 0;
  
  const pulseScale = 1 + (avgFreq / 255) * 0.15;
  const glowOpacity = 0.05 + (avgFreq / 255) * 0.2;

  return (
    <div className="relative w-80 h-80 md:w-[500px] md:h-[500px] mx-auto">
      {/* Atmospheric Stage Glow - Reacts to Audio */}
      <motion.div 
        animate={{ 
          scale: isPlaying ? pulseScale : 1,
          opacity: isPlaying ? glowOpacity : 0.05
        }}
        className="absolute inset-[-60px] bg-yellow-500 blur-[100px] rounded-full" 
      />
      
      <motion.div 
        animate={{ rotate: isPlaying ? 360 : 0 }}
        transition={{ duration: 6, repeat: Infinity, ease: "linear" }}
        className={cn(
          "w-full h-full rounded-full shadow-[0_0_120px_rgba(0,0,0,0.9)] flex items-center justify-center overflow-hidden relative border-[4px] border-[#bf953f]/30",
          isPlaying && "pulse-gold"
        )}
      >
        {/* CSS Gold Record Logo */}
        <div className="absolute inset-0 bg-gradient-to-br from-[#bf953f] via-[#fcf6ba] to-[#aa771c] flex items-center justify-center">
          {/* Concentric Grooves */}
          <div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'repeating-radial-gradient(circle, transparent, transparent 2px, black 3px, transparent 4px)' }} />
          
          {/* Logo Text Overlay */}
          <div className="relative z-10 flex flex-col items-center text-center px-12">
            <h2 className="text-4xl md:text-7xl font-display text-[#800000] leading-none tracking-tighter drop-shadow-md">
              Karl E.A.<br />Presley
            </h2>
            <div className="h-px w-24 bg-[#800000]/30 my-4" />
            <p className="text-xl md:text-4xl font-serif italic font-bold text-[#800000] tracking-tight drop-shadow-sm">
              Productions
            </p>
          </div>
        </div>
        
        {/* Metallic Shimmer Overlay */}
        <div className="absolute inset-0 gold-shimmer opacity-30 pointer-events-none" />
      </motion.div>
      
      {/* Luxury Needle Arm */}
      <motion.div 
        animate={{ rotate: isPlaying ? 24 : -25 }}
        transition={{ type: "spring", stiffness: 35, damping: 20, mass: 1.5 }}
        className="absolute -top-16 -right-16 w-64 h-10 bg-gradient-to-b from-gray-200 via-gray-400 to-gray-600 rounded-full origin-right shadow-[0_20px_50px_rgba(0,0,0,0.5)] z-30 border-[1px] border-white/30"
        style={{ transformOrigin: 'right center' }}
      >
        <div className="absolute left-0 top-1/2 -translate-y-1/2 w-14 h-14 bg-zinc-800 rounded-xl shadow-2xl border border-white/10 flex items-center justify-center">
          <div className="w-1.5 h-10 bg-red-600 rounded-full shadow-[0_0_15px_rgba(220,38,38,1)]" />
        </div>
      </motion.div>
    </div>
  );
};

function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [songs, setSongs] = useState<Song[]>([]);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [currentSongIndex, setCurrentSongIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [mcIntro, setMcIntro] = useState<MCIntroduction | null>(null);
  const [isIntroLoading, setIsIntroLoading] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [requesting, setRequesting] = useState(false);
  const [songRequests, setSongRequests] = useState<any[]>([]);
  const [isVeoLoading, setIsVeoLoading] = useState(false);
  const [veoVideoUrl, setVeoVideoUrl] = useState<string | null>(null);
  const [veoError, setVeoError] = useState<string | null>(null);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [logoError, setLogoError] = useState(false);
  const [userRating, setUserRating] = useState<number>(0);
  const [audioData, setAudioData] = useState<Uint8Array>(new Uint8Array(0));
  
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const analyzerRef = useRef<AnalyserNode | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  // --- Audio Visualization Setup ---
  useEffect(() => {
    if (!audioRef.current) return;

    const initAudio = () => {
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
        analyzerRef.current = audioContextRef.current.createAnalyser();
        analyzerRef.current.fftSize = 256;
        
        sourceRef.current = audioContextRef.current.createMediaElementSource(audioRef.current);
        sourceRef.current.connect(analyzerRef.current);
        analyzerRef.current.connect(audioContextRef.current.destination);
      }
    };

    const updateVisuals = () => {
      if (analyzerRef.current) {
        const dataArray = new Uint8Array(analyzerRef.current.frequencyBinCount);
        analyzerRef.current.getByteFrequencyData(dataArray);
        setAudioData(dataArray);
      }
      animationFrameRef.current = requestAnimationFrame(updateVisuals);
    };

    const handlePlay = () => {
      initAudio();
      if (audioContextRef.current?.state === 'suspended') {
        audioContextRef.current.resume();
      }
      updateVisuals();
    };

    const handlePause = () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };

    const audio = audioRef.current;
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);

    return () => {
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, []);

  // --- Veo API Key Check ---
  useEffect(() => {
    const checkKey = async () => {
      if (window.aistudio?.hasSelectedApiKey) {
        const hasKey = await window.aistudio.hasSelectedApiKey();
        setHasApiKey(hasKey);
      }
    };
    checkKey();
  }, []);

  // --- Auth & Profile ---
  useEffect(() => {
    const testConnection = async () => {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        if (error instanceof Error && error.message.includes('the client is offline')) {
          console.error("Please check your Firebase configuration. The client is offline.");
        }
      }
    };
    testConnection();

    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        const path = `users/${u.uid}`;
        try {
          const docRef = doc(db, 'users', u.uid);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            setProfile(docSnap.data() as UserProfile);
          } else {
            const newProfile: UserProfile = {
              email: u.email || '',
              role: u.email === 'theelvispresleyshow@gmail.com' ? 'admin' : 'fan'
            };
            await setDoc(docRef, { ...newProfile, createdAt: serverTimestamp() });
            setProfile(newProfile);
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, path);
        }
      } else {
        setProfile(null);
      }
    });
    return unsubscribe;
  }, []);

  // --- Songs ---
  useEffect(() => {
    const path = 'songs';
    const q = query(collection(db, path), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const s = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Song));
      setSongs(s);

      // Deep linking: Check for songId in URL
      const params = new URLSearchParams(window.location.search);
      const songId = params.get('songId');
      if (songId && s.length > 0) {
        const index = s.findIndex(song => song.id === songId);
        if (index !== -1) {
          setCurrentSongIndex(index);
        }
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    });
    return unsubscribe;
  }, []);

  // --- Favorites ---
  useEffect(() => {
    if (!user) {
      setFavorites(new Set());
      return;
    }

    const path = `users/${user.uid}/userFavorites`;
    const unsubscribe = onSnapshot(collection(db, path), (snapshot) => {
      const favs = new Set<string>();
      snapshot.docs.forEach(doc => {
        if (doc.data().favorited) {
          favs.add(doc.id);
        }
      });
      setFavorites(favs);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    });
    return unsubscribe;
  }, [user]);
  
  const currentSong = songs[currentSongIndex];

  // --- Current User's Rating for Current Song ---
  useEffect(() => {
    if (!user || !currentSong) {
      setUserRating(0);
      return;
    }

    const path = `songs/${currentSong.id}/ratings/${user.uid}`;
    const unsubscribe = onSnapshot(doc(db, `songs/${currentSong.id}/ratings`, user.uid), (snapshot) => {
      if (snapshot.exists()) {
        setUserRating(snapshot.data().rating);
      } else {
        setUserRating(0);
      }
    }, (error) => {
      // Silently fail for ratings if not found or permission denied (though rules allow read)
      console.warn("Rating fetch error:", error);
    });
    return unsubscribe;
  }, [user, currentSong]);

  const handleRate = async (rating: number) => {
    if (!user) {
      handleSignIn();
      return;
    }
    if (!currentSong) return;

    const path = `songs/${currentSong.id}/ratings/${user.uid}`;
    try {
      await runTransaction(db, async (transaction) => {
        const songRef = doc(db, 'songs', currentSong.id);
        const ratingRef = doc(db, `songs/${currentSong.id}/ratings`, user.uid);
        
        const songSnap = await transaction.get(songRef);
        const ratingSnap = await transaction.get(ratingRef);

        if (!songSnap.exists()) throw new Error("Song does not exist!");

        const songData = songSnap.data() as Song;
        const oldRating = ratingSnap.exists() ? ratingSnap.data().rating : 0;
        
        let newRatingCount = songData.ratingCount || 0;
        let newAverageRating = songData.averageRating || 0;

        if (!ratingSnap.exists()) {
          // New rating
          newAverageRating = ((newAverageRating * newRatingCount) + rating) / (newRatingCount + 1);
          newRatingCount += 1;
        } else {
          // Update existing rating
          newAverageRating = ((newAverageRating * newRatingCount) - oldRating + rating) / newRatingCount;
        }

        transaction.set(ratingRef, {
          rating,
          userId: user.uid,
          createdAt: serverTimestamp()
        });

        transaction.update(songRef, {
          averageRating: newAverageRating,
          ratingCount: newRatingCount
        });
      });
      setUserRating(rating);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const toggleFavorite = async (songId: string) => {
    if (!user) {
      handleSignIn();
      return;
    }

    const isFavorited = favorites.has(songId);
    
    // Optimistic Update: Update UI immediately
    setFavorites(prev => {
      const next = new Set(prev);
      if (isFavorited) {
        next.delete(songId);
      } else {
        next.add(songId);
      }
      return next;
    });

    const path = `users/${user.uid}/userFavorites/${songId}`;
    try {
      await setDoc(doc(db, `users/${user.uid}/userFavorites`, songId), {
        favorited: !isFavorited,
        updatedAt: serverTimestamp()
      });
    } catch (err) {
      // Revert Optimistic Update on error
      setFavorites(prev => {
        const next = new Set(prev);
        if (isFavorited) {
          next.add(songId);
        } else {
          next.delete(songId);
        }
        return next;
      });
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const handleSignIn = () => {
    const provider = new GoogleAuthProvider();
    signInWithPopup(auth, provider);
  };

  const handleSignOut = () => signOut(auth);

  const handleShare = async (songId: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set('songId', songId);
    const shareUrl = url.toString();

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedId(songId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch (err) {
      console.error("Failed to copy link:", err);
    }
  };

  const playSong = async (index: number) => {
    setCurrentSongIndex(index);
    setIsPlaying(true);
    
    const song = songs[index];
    if (song) {
      setIsIntroLoading(true);
      const intro = await generateMCIntroduction(song.title, song.description);
      setMcIntro(intro);
      setIsIntroLoading(false);
    }
  };

  const togglePlay = () => {
    if (audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
      } else {
        audioRef.current.play();
      }
      setIsPlaying(!isPlaying);
    }
  };

  const nextSong = () => {
    const next = (currentSongIndex + 1) % songs.length;
    playSong(next);
  };

  const prevSong = () => {
    const prev = (currentSongIndex - 1 + songs.length) % songs.length;
    playSong(prev);
  };

  const handleUpload = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user || profile?.role !== 'admin') return;

    const form = e.currentTarget;
    const formData = new FormData(form);
    const file = formData.get('audio') as File;
    const title = formData.get('title') as string;
    const description = formData.get('description') as string;
    const story = formData.get('story') as string;

    if (!file || !title) return;

    setUploading(true);
    const path = 'songs';
    try {
      const storageRef = ref(storage, `songs/${Date.now()}_${file.name}`);
      await uploadBytes(storageRef, file);
      const audioUrl = await getDownloadURL(storageRef);

      await addDoc(collection(db, path), {
        title,
        artist: 'Karl E.A. Presley',
        audioUrl,
        description,
        story,
        createdAt: serverTimestamp(),
        userId: user.uid
      });
      form.reset();
      setShowAdmin(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setUploading(false);
    }
  };

  useEffect(() => {
    if (!user || profile?.role !== 'admin') {
      setSongRequests([]);
      return;
    }

    const path = 'songRequests';
    const q = query(collection(db, path), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setSongRequests(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    });
    return unsubscribe;
  }, [user, profile]);

  const deleteSong = async (id: string) => {
    if (window.confirm('Are you sure you want to delete this song?')) {
      const path = `songs/${id}`;
      try {
        await deleteDoc(doc(db, 'songs', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    }
  };

  const handleRequestSong = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) {
      handleSignIn();
      return;
    }

    const form = e.currentTarget;
    const formData = new FormData(form);
    const songTitle = formData.get('songTitle') as string;

    if (!songTitle) return;

    setRequesting(true);
    const path = 'songRequests';
    try {
      await addDoc(collection(db, path), {
        songTitle,
        userId: user.uid,
        userEmail: user.email,
        createdAt: serverTimestamp()
      });
      alert('Your request has been sent to the Admin. TCB!');
      form.reset();
      setSearchTerm('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setRequesting(false);
    }
  };

  const deleteRequest = async (id: string) => {
    const path = `songRequests/${id}`;
    try {
      await deleteDoc(doc(db, 'songRequests', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const filteredSongs = songs.filter(song => 
    song.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    song.artist.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleGenerateVeoVideo = async () => {
    if (!hasApiKey) {
      if (window.aistudio?.openSelectKey) {
        await window.aistudio.openSelectKey();
        setHasApiKey(true);
      }
      return;
    }

    setIsVeoLoading(true);
    setVeoError(null);
    setVeoVideoUrl(null);

    try {
      const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY;
      if (!apiKey) throw new Error("API Key not found");

      const ai = new GoogleGenAI({ apiKey });
      
      let operation = await ai.models.generateVideos({
        model: 'veo-3.1-lite-generate-preview',
        prompt: "A high-quality cinematic promotional video for the 'Pay it Forward TCB' project, featuring a charismatic performer like Karl E.A. Presley on a luxury Las Vegas stage, gold records, and a message of kindness and business excellence. Cinematic lighting, gold and red accents, 4k detail.",
        config: {
          numberOfVideos: 1,
          resolution: '1080p',
          aspectRatio: '16:9'
        }
      });

      // Poll for completion
      while (!operation.done) {
        await new Promise(resolve => setTimeout(resolve, 10000));
        operation = await ai.operations.getVideosOperation({ operation });
      }

      const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
      if (!downloadLink) throw new Error("Failed to get video download link");

      const response = await fetch(downloadLink, {
        method: 'GET',
        headers: {
          'x-goog-api-key': apiKey,
        },
      });

      if (!response.ok) throw new Error("Failed to fetch video file");

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      setVeoVideoUrl(url);
    } catch (err: any) {
      console.error("Veo Error:", err);
      if (err.message?.includes("Requested entity was not found")) {
        setVeoError("API Key session expired. Please select your key again.");
        setHasApiKey(false);
      } else {
        setVeoError(err.message || "Failed to generate video. Please try again.");
      }
    } finally {
      setIsVeoLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-black text-white font-sans overflow-x-hidden">
      {/* Immersive Background */}
      <div className="fixed inset-0 z-0">
        <div className="absolute inset-0 bg-gradient-to-b from-zinc-900/20 to-black" />
        <div className="absolute inset-0 spotlight opacity-40" />
        <div className="absolute top-0 left-0 w-full h-full bg-[url('https://images.unsplash.com/photo-1514525253361-bee8718a300a?auto=format&fit=crop&q=80&w=2000')] bg-cover bg-center opacity-10 mix-blend-overlay" />
      </div>

      {/* Luxury Navigation */}
      <nav className="relative z-50 px-12 py-10 flex justify-between items-center max-w-[1800px] mx-auto">
        <motion.div 
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          className="flex items-center gap-6"
        >
          <div className="w-20 h-20 gold-border rounded-full overflow-hidden relative">
            {!logoError ? (
              <img 
                src="https://storage.googleapis.com/static.ai-studio.google.com/content/7027581779607871488/input_file_0.png" 
                alt="Karl E.A. Presley Productions" 
                className="w-full h-full object-cover" 
                referrerPolicy="no-referrer" 
                onError={() => setLogoError(true)}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#bf953f] to-[#aa771c]">
                <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'repeating-radial-gradient(circle, transparent, transparent 1px, black 2px)' }} />
                <span className="text-[10px] font-display text-[#800000] leading-none text-center font-black">Karl E.A.<br/>Presley</span>
              </div>
            )}
          </div>
          <div className="space-y-1">
            <h1 className="text-4xl font-display uppercase tracking-tighter leading-none text-white text-shadow-luxury">Karl E.A. Presley</h1>
            <p className="text-[11px] uppercase tracking-[0.8em] text-red-500 font-black">Karl E.A. Presley Productions • Las Vegas</p>
          </div>
        </motion.div>

        <div className="flex items-center gap-8">
          {/* Subtle Waveform Visualizer */}
          {isPlaying && audioData.length > 0 && (
            <div className="hidden md:flex items-end gap-1 h-8 px-8 border-x border-white/5">
              {Array.from({ length: 12 }).map((_, i) => {
                const freq = audioData[i * 4] || 0;
                const height = Math.max(4, (freq / 255) * 32);
                return (
                  <motion.div
                    key={i}
                    animate={{ height }}
                    className="w-1 bg-red-500/40 rounded-full"
                    transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                  />
                );
              })}
            </div>
          )}
          {user ? (
            <div className="flex items-center gap-6">
              {profile?.role === 'admin' && (
                <button 
                  onClick={() => setShowAdmin(!showAdmin)}
                  className="w-12 h-12 rounded-full border border-white/10 flex items-center justify-center hover:bg-white/5 transition-all"
                >
                  <Plus size={20} />
                </button>
              )}
              <div className="flex items-center gap-4 px-6 py-3 luxury-glass rounded-full">
                <img src={user.photoURL || ''} alt="" className="w-8 h-8 rounded-full grayscale hover:grayscale-0 transition-all" referrerPolicy="no-referrer" />
                <span className="text-[10px] uppercase font-black tracking-widest hidden md:inline">{user.displayName}</span>
                <button onClick={handleSignOut} className="text-white/30 hover:text-white transition-colors">
                  <LogOut size={16} />
                </button>
              </div>
            </div>
          ) : (
            <button 
              onClick={handleSignIn}
              className="px-10 py-4 border border-white/20 rounded-full text-[10px] uppercase font-black tracking-[0.3em] hover:bg-white hover:text-black transition-all"
            >
              Enter Showroom
            </button>
          )}
        </div>
      </nav>

      <main className="relative z-10 max-w-[1800px] mx-auto px-12 py-12 grid grid-cols-1 lg:grid-cols-12 gap-24 items-center min-h-[calc(100vh-200px)]">
        
        {/* Left: The Stage (Col 7) */}
        <div className="lg:col-span-7 space-y-24">
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 1.5, ease: "easeOut" }}
            className="relative"
          >
            <GoldRecord isPlaying={isPlaying} audioData={audioData} />
          </motion.div>

          <div className="space-y-12">
            <div className="flex flex-col items-center text-center space-y-4">
              <motion.div 
                key={currentSong?.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-2"
              >
                <span className="text-[12px] uppercase tracking-[1em] text-white/50 font-black">Now Performing</span>
                <h2 className="text-7xl md:text-9xl font-display uppercase leading-none tracking-tighter text-white text-shadow-luxury">
                  {currentSong?.title || "The Jukebox"}
                </h2>
                <div className="flex items-center justify-center gap-4">
                  <p className="text-2xl font-serif italic text-red-500 tracking-wide text-shadow-red">
                    {currentSong?.artist || "Karl E.A. Presley"}
                  </p>
                  {currentSong && (
                    <div className="flex items-center gap-4">
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            onClick={() => handleRate(star)}
                            className="p-1 hover:scale-125 transition-transform"
                          >
                            <Star 
                              size={20} 
                              className={cn(
                                "transition-colors",
                                star <= userRating ? "text-yellow-500 fill-yellow-500" : "text-white/20"
                              )} 
                            />
                          </button>
                        ))}
                      </div>
                      {currentSong.ratingCount && currentSong.ratingCount > 0 && (
                        <span className="text-[10px] uppercase tracking-widest text-white/40 font-black">
                          ({currentSong.averageRating?.toFixed(1)} / {currentSong.ratingCount})
                        </span>
                      )}
                    </div>
                  )}
                  {currentSong && (
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => toggleFavorite(currentSong.id)}
                        className="p-2 hover:scale-110 transition-transform"
                      >
                        <Heart 
                          size={24} 
                          className={cn(
                            "transition-colors",
                            favorites.has(currentSong.id) ? "text-red-600 fill-red-600" : "text-white/30"
                          )} 
                        />
                      </button>
                      <button 
                        onClick={() => handleShare(currentSong.id)}
                        className="p-2 hover:scale-110 transition-transform relative"
                      >
                        <AnimatePresence>
                          {copiedId === currentSong.id && (
                            <motion.span 
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -10 }}
                              className="absolute -top-8 left-1/2 -translate-x-1/2 text-[8px] uppercase font-black tracking-widest text-red-500 whitespace-nowrap"
                            >
                              Copied!
                            </motion.span>
                          )}
                        </AnimatePresence>
                        {copiedId === currentSong.id ? <Check size={24} className="text-red-500" /> : <Share2 size={24} className="text-white/30 hover:text-white transition-colors" />}
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            </div>

            {/* Cinematic Controls */}
            <div className="flex items-center justify-center gap-16">
              <button onClick={prevSong} className="text-white/20 hover:text-white transition-all hover:scale-110">
                <SkipBack size={48} strokeWidth={1} />
              </button>
              <button 
                onClick={togglePlay}
                className="w-32 h-32 rounded-full border border-white/10 flex items-center justify-center hover:bg-white/5 transition-all group relative"
              >
                <div className="absolute inset-0 rounded-full border border-yellow-500/20 animate-ping opacity-20" />
                {isPlaying ? <Pause size={48} strokeWidth={1} /> : <Play size={48} strokeWidth={1} className="ml-2" />}
              </button>
              <button onClick={nextSong} className="text-white/20 hover:text-white transition-all hover:scale-110">
                <SkipForward size={48} strokeWidth={1} />
              </button>
            </div>

            <audio ref={audioRef} src={currentSong?.audioUrl} onEnded={nextSong} crossOrigin="anonymous" />
          </div>
        </div>

        {/* Right: Program & MC (Col 5) */}
        <div className="lg:col-span-5 space-y-16 h-full flex flex-col justify-center">
          <AnimatePresence mode="wait">
            {isIntroLoading ? (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="space-y-8"
              >
                <div className="h-px w-full bg-white/10" />
                <div className="space-y-4">
                  <div className="h-8 w-3/4 bg-white/5 rounded animate-pulse" />
                  <div className="h-8 w-1/2 bg-white/5 rounded animate-pulse" />
                </div>
                <p className="text-[10px] uppercase tracking-[0.5em] text-white/20 font-black animate-pulse">The MC is approaching the mic...</p>
              </motion.div>
            ) : mcIntro ? (
              <motion.div 
                key={currentSong?.id}
                initial={{ opacity: 0, x: 40 }}
                animate={{ opacity: 1, x: 0 }}
                className="space-y-16"
              >
                {/* MC Intro Section - Theatrical Spotlight */}
                <div className="relative p-12 rounded-[60px] overflow-hidden group">
                  <div className="absolute inset-0 spotlight opacity-40 group-hover:opacity-60 transition-opacity duration-1000" />
                  <div className="absolute inset-0 bg-gradient-to-b from-transparent via-black/20 to-black/40" />
                  
                  <div className="relative z-10 space-y-10">
                    <div className="flex items-center justify-center gap-6">
                      <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[#bf953f] to-transparent opacity-30" />
                      <div className="flex items-center gap-3">
                        <Mic2 size={16} className="text-[#bf953f] animate-pulse" />
                        <span className="text-[11px] uppercase tracking-[0.6em] text-[#bf953f] font-black drop-shadow-sm">Live from the Showroom</span>
                      </div>
                      <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[#bf953f] to-transparent opacity-30" />
                    </div>

                    <div className="relative text-center px-8">
                      <Quote className="absolute -top-6 -left-2 text-white/5 w-24 h-24 rotate-12" />
                      <p className="text-4xl md:text-6xl font-serif italic leading-[1.1] text-white font-medium drop-shadow-[0_5px_15px_rgba(0,0,0,0.6)] tracking-tight">
                        {mcIntro.introduction}
                      </p>
                      <Quote className="absolute -bottom-6 -right-2 text-white/5 w-24 h-24 -rotate-12" />
                    </div>

                    <div className="flex justify-center">
                      <div className="flex gap-2">
                        {[...Array(3)].map((_, i) => (
                          <div key={i} className="w-1.5 h-1.5 rounded-full bg-[#bf953f]/40" />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* TCB Story Section - Gold Foil Aesthetic */}
                <div className="relative group">
                  <div className="absolute -inset-1 bg-gradient-to-r from-[#bf953f] via-[#fcf6ba] to-[#aa771c] rounded-[42px] blur opacity-20 group-hover:opacity-40 transition duration-1000" />
                  <div className="relative space-y-10 gold-border p-16 rounded-[40px] shadow-2xl overflow-hidden">
                    <div className="absolute top-0 right-0 p-8 opacity-5">
                      <span className="text-8xl font-display uppercase tracking-tighter leading-none">TCB</span>
                    </div>

                    <div className="flex items-center gap-6">
                      <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#bf953f] to-[#aa771c] flex items-center justify-center shadow-lg shadow-yellow-900/20">
                        <Heart size={20} className="text-[#800000] fill-[#800000]/20" />
                      </div>
                      <div className="space-y-1">
                        <span className="text-[12px] uppercase tracking-[0.5em] text-[#bf953f] font-black block">Pay It Forward</span>
                        <div className="h-0.5 w-12 bg-red-600" />
                      </div>
                    </div>

                    <div className="space-y-8 relative z-10">
                      <h3 className="text-4xl font-display uppercase tracking-tight text-white/80 leading-none">
                        The Story <span className="text-[#bf953f]">Behind</span> the Track
                      </h3>
                      <p className="text-2xl md:text-3xl font-serif leading-relaxed text-white/90 font-light italic drop-shadow-sm border-l-2 border-[#bf953f]/20 pl-8">
                        {currentSong?.story || mcIntro.story}
                      </p>
                    </div>

                    <div className="pt-10 flex justify-between items-center relative z-10">
                      <div className="flex items-center gap-4">
                        <Sparkles size={16} className="text-[#bf953f]" />
                        <span className="text-[10px] uppercase tracking-[0.4em] text-white/30 font-black">Taking Care of Business</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="w-2 h-2 bg-red-600 rounded-full shadow-[0_0_15px_rgba(220,38,38,0.8)] animate-pulse" />
                        <span className="text-[9px] uppercase tracking-widest text-red-500 font-bold">On Air</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Veo Promo Video Section */}
                <div className="space-y-8 luxury-glass p-12 rounded-[40px] border-white/10 shadow-2xl relative overflow-hidden">
                  <div className="absolute inset-0 bg-gradient-to-br from-red-600/5 to-transparent pointer-events-none" />
                  <div className="flex items-center justify-between relative z-10">
                    <div className="flex items-center gap-4">
                      <Video size={24} className="text-red-500" />
                      <span className="text-[12px] uppercase tracking-[0.5em] text-white/50 font-black">Promo Generator</span>
                    </div>
                    {!hasApiKey && (
                      <button 
                        onClick={() => window.aistudio?.openSelectKey?.()}
                        className="text-[9px] uppercase tracking-widest text-red-500 hover:text-red-400 transition-colors flex items-center gap-2"
                      >
                        <ExternalLink size={12} />
                        Setup Veo Key
                      </button>
                    )}
                  </div>

                  <div className="space-y-6 relative z-10">
                    <h3 className="text-3xl font-display uppercase tracking-tight text-white">Generate Project Promo</h3>
                    <p className="text-lg font-serif italic text-white/60 leading-relaxed">
                      Create a cinematic promotional video for the 'Pay it Forward TCB' project featuring Karl E.A. Presley.
                    </p>

                    {veoVideoUrl ? (
                      <div className="space-y-4">
                        <video 
                          src={veoVideoUrl} 
                          controls 
                          className="w-full rounded-2xl border border-white/10 shadow-2xl"
                        />
                        <button 
                          onClick={handleGenerateVeoVideo}
                          className="w-full py-4 border border-white/10 rounded-full text-[10px] uppercase font-black tracking-[0.3em] hover:bg-white/5 transition-all"
                        >
                          Generate New Version
                        </button>
                      </div>
                    ) : (
                      <button 
                        onClick={handleGenerateVeoVideo}
                        disabled={isVeoLoading}
                        className="w-full py-6 bg-white text-black text-[10px] uppercase font-black tracking-[0.5em] hover:bg-zinc-200 transition-all rounded-full flex items-center justify-center gap-3 disabled:opacity-50"
                      >
                        {isVeoLoading ? (
                          <>
                            <Loader2 size={16} className="animate-spin" />
                            <span>Directing the Scene...</span>
                          </>
                        ) : (
                          <>
                            <Video size={16} />
                            <span>Generate Promo Video</span>
                          </>
                        )}
                      </button>
                    )}

                    {veoError && (
                      <p className="text-xs text-red-500 font-serif italic text-center">{veoError}</p>
                    )}

                    {isVeoLoading && (
                      <div className="space-y-2 text-center">
                        <p className="text-[9px] uppercase tracking-[0.3em] text-white/30 font-black animate-pulse">
                          Lights, Camera, Action...
                        </p>
                        <p className="text-[8px] uppercase tracking-[0.2em] text-white/20">
                          This may take a few minutes. Please stay on the stage.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            ) : (
              <div className="space-y-12">
                <div className="space-y-4">
                  <h3 className="text-6xl font-display uppercase tracking-tighter leading-none text-white/30">The Showroom</h3>
                  <p className="text-xl font-serif italic text-white/50 max-w-md">
                    Please select a track from the program below to begin the performance.
                  </p>
                </div>

                {/* Search Bar */}
                <div className="relative">
                  <Search className="absolute left-6 top-1/2 -translate-y-1/2 text-white/30" size={20} />
                  <input 
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search the Jukebox..."
                    className="w-full bg-white/5 border border-white/10 rounded-full py-5 pl-16 pr-8 text-xl font-serif italic focus:outline-none focus:border-white/30 transition-all"
                  />
                </div>
                
                {/* Program List */}
                <div className="space-y-4 max-h-[400px] overflow-y-auto pr-6 custom-scrollbar">
                  {filteredSongs.length > 0 ? (
                    filteredSongs.map((song) => {
                      const idx = songs.findIndex(s => s.id === song.id);
                      return (
                        <div
                          key={song.id}
                          onClick={() => playSong(idx)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              playSong(idx);
                            }
                          }}
                          role="button"
                          tabIndex={0}
                          className="w-full group flex items-center justify-between py-6 border-b border-white/20 hover:border-white/40 transition-all cursor-pointer outline-none focus:border-white/60"
                        >
                          <div className="flex items-center gap-8">
                            <span className="text-sm font-mono text-white/40 group-hover:text-white transition-colors">
                              {(idx + 1).toString().padStart(2, '0')}
                            </span>
                            <div className="text-left">
                              <p className="text-3xl font-display uppercase tracking-tight group-hover:text-red-500 transition-colors text-white">{song.title}</p>
                              <div className="flex items-center gap-4 mt-1">
                                <p className="text-[10px] uppercase tracking-[0.3em] text-white/40 font-black">Karl E.A. Presley</p>
                                {song.ratingCount && song.ratingCount > 0 && (
                                  <div className="flex items-center gap-1">
                                    <Star size={8} className="text-yellow-500 fill-yellow-500" />
                                    <span className="text-[8px] uppercase tracking-widest text-white/30 font-black">
                                      {song.averageRating?.toFixed(1)}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-4">
                            {profile?.role === 'admin' && (
                              <button 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteSong(song.id);
                                }}
                                className="w-10 h-10 rounded-full border border-white/10 flex items-center justify-center hover:bg-red-500/20 hover:text-red-500 transition-all"
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                handleShare(song.id);
                              }}
                              className="w-10 h-10 rounded-full border border-white/10 flex items-center justify-center hover:bg-white/5 transition-all relative"
                            >
                              <AnimatePresence>
                                {copiedId === song.id && (
                                  <motion.span 
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -10 }}
                                    className="absolute -top-8 left-1/2 -translate-x-1/2 text-[8px] uppercase font-black tracking-widest text-red-500 whitespace-nowrap"
                                  >
                                    Copied!
                                  </motion.span>
                                )}
                              </AnimatePresence>
                              {copiedId === song.id ? <Check size={16} className="text-red-500" /> : <Share2 size={16} className="text-white/30 hover:text-white transition-colors" />}
                            </button>
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFavorite(song.id);
                              }}
                              className="w-10 h-10 rounded-full border border-white/10 flex items-center justify-center hover:bg-white/5 transition-all"
                            >
                              <Heart 
                                size={16} 
                                className={cn(
                                  "transition-colors",
                                  favorites.has(song.id) ? "text-red-600 fill-red-600" : "text-white/30"
                                )} 
                              />
                            </button>
                            <div className="w-12 h-12 rounded-full border border-white/20 flex items-center justify-center group-hover:bg-white group-hover:text-black transition-all">
                              <Play size={20} />
                            </div>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <motion.div 
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="space-y-8 py-12 text-center luxury-glass rounded-[40px] border-white/10"
                    >
                      <div className="space-y-4">
                        <Music className="mx-auto text-white/20" size={48} strokeWidth={1} />
                        <p className="text-2xl font-serif italic text-white/60">No tracks found matching "{searchTerm}"</p>
                      </div>
                      
                      <div className="h-px w-24 bg-white/10 mx-auto" />
                      
                      <form onSubmit={handleRequestSong} className="space-y-6 px-12">
                        <p className="text-[10px] uppercase tracking-[0.3em] text-red-500 font-black">Request this track</p>
                        <div className="relative">
                          <input 
                            name="songTitle"
                            defaultValue={searchTerm}
                            required
                            className="w-full bg-transparent border-b border-white/10 py-4 text-2xl font-display uppercase tracking-tight focus:outline-none focus:border-white transition-all text-center"
                            placeholder="SONG TITLE"
                          />
                        </div>
                        <button 
                          disabled={requesting}
                          className="w-full py-4 bg-white text-black text-[10px] uppercase font-black tracking-[0.5em] hover:bg-zinc-200 transition-all rounded-full flex items-center justify-center gap-3"
                        >
                          {requesting ? "Sending..." : (
                            <>
                              <Send size={14} />
                              <span>Send Request</span>
                            </>
                          )}
                        </button>
                      </form>
                    </motion.div>
                  )}
                </div>
              </div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Admin Modal (Luxury Version) */}
      <AnimatePresence>
        {showAdmin && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-12 bg-black/95 backdrop-blur-3xl"
          >
            <motion.div 
              initial={{ scale: 0.95, y: 40 }}
              animate={{ scale: 1, y: 0 }}
              className="w-full max-w-3xl space-y-16"
            >
              <div className="flex justify-between items-end">
                <div className="space-y-2">
                  <span className="text-[10px] uppercase tracking-[0.5em] text-white/30 font-black">Admin Console</span>
                  <h2 className="text-7xl font-display uppercase tracking-tighter">Add Track</h2>
                </div>
                <button onClick={() => setShowAdmin(false)} className="text-white/30 hover:text-white transition-colors mb-2">
                  <SkipBack size={48} strokeWidth={1} />
                </button>
              </div>

              <form onSubmit={handleUpload} className="grid grid-cols-1 md:grid-cols-2 gap-12">
                <div className="space-y-12">
                  <div className="space-y-4">
                    <label className="text-[10px] uppercase tracking-[0.3em] text-white/30 font-black">Song Title</label>
                    <input name="title" required className="w-full bg-transparent border-b border-white/10 py-4 text-3xl font-display uppercase tracking-tight focus:outline-none focus:border-white transition-all" placeholder="TITLE" />
                  </div>
                  <div className="space-y-4">
                    <label className="text-[10px] uppercase tracking-[0.3em] text-white/30 font-black">Description</label>
                    <textarea name="description" className="w-full bg-transparent border-b border-white/10 py-4 text-xl font-serif italic focus:outline-none focus:border-white transition-all h-24 resize-none" placeholder="Short teaser..." />
                  </div>
                  <div className="space-y-4">
                    <label className="text-[10px] uppercase tracking-[0.3em] text-white/30 font-black">TCB Story</label>
                    <textarea name="story" className="w-full bg-transparent border-b border-white/10 py-4 text-xl font-serif italic focus:outline-none focus:border-white transition-all h-32 resize-none" placeholder="The full story behind the track..." />
                  </div>
                </div>
                
                <div className="space-y-12">
                  <div className="space-y-4">
                    <label className="text-[10px] uppercase tracking-[0.3em] text-white/30 font-black">Audio Asset</label>
                    <div className="relative group aspect-square luxury-glass rounded-[40px] flex flex-col items-center justify-center border-dashed border-white/10 border-2 hover:border-white/30 transition-all">
                      <input type="file" name="audio" accept="audio/*" required className="absolute inset-0 opacity-0 cursor-pointer z-10" />
                      <Upload size={48} strokeWidth={1} className="text-white/10 group-hover:text-white transition-colors" />
                      <span className="text-[9px] uppercase tracking-[0.3em] text-white/20 mt-4">Select File</span>
                    </div>
                  </div>
                  <button disabled={uploading} className="w-full py-8 bg-white text-black text-[10px] uppercase font-black tracking-[0.5em] hover:bg-zinc-200 transition-all">
                    {uploading ? "Processing..." : "Add to Program"}
                  </button>
                </div>
              </form>

              {/* Song Requests Section */}
              {songRequests.length > 0 && (
                <div className="space-y-8 pt-16 border-t border-white/10">
                  <div className="space-y-2">
                    <span className="text-[10px] uppercase tracking-[0.5em] text-red-500 font-black">Fan Requests</span>
                    <h3 className="text-4xl font-display uppercase tracking-tighter">Requested Tracks</h3>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {songRequests.map((req) => (
                      <div key={req.id} className="luxury-glass p-8 rounded-[30px] border-white/10 flex justify-between items-center group">
                        <div className="space-y-1">
                          <p className="text-2xl font-display uppercase tracking-tight text-white">{req.songTitle}</p>
                          <p className="text-[10px] uppercase tracking-widest text-white/40">Requested by {req.userEmail}</p>
                        </div>
                        <button 
                          onClick={() => deleteRequest(req.id)}
                          className="w-10 h-10 rounded-full border border-white/10 flex items-center justify-center hover:bg-red-500/20 hover:text-red-500 transition-all opacity-0 group-hover:opacity-100"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Luxury Footer */}
      <footer className="relative z-10 py-32 px-12 border-t border-white/10 mt-32">
        <div className="max-w-[1800px] mx-auto grid grid-cols-1 md:grid-cols-3 gap-16 items-end">
          <div className="space-y-8">
            <div className="w-16 h-16 gold-border rounded-full overflow-hidden relative">
              {!logoError ? (
                <img 
                  src="https://storage.googleapis.com/static.ai-studio.google.com/content/7027581779607871488/input_file_0.png" 
                  alt="Karl E.A. Presley Productions" 
                  className="w-full h-full object-cover" 
                  referrerPolicy="no-referrer" 
                  onError={() => setLogoError(true)}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#bf953f] to-[#aa771c]">
                  <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'repeating-radial-gradient(circle, transparent, transparent 1px, black 2px)' }} />
                  <span className="text-[8px] font-display text-[#800000] leading-none text-center font-black">Karl E.A.<br/>Presley</span>
                </div>
              )}
            </div>
            <p className="text-4xl font-display uppercase tracking-tighter text-white/40">Karl E.A. Presley</p>
          </div>
          
          <div className="text-center space-y-4">
            <p className="text-[12px] uppercase tracking-[0.8em] text-white/30 font-black">Karl E.A. Presley Productions &copy; 2026</p>
            <div className="flex justify-center gap-4">
              <div className="w-1.5 h-1.5 bg-white/20 rounded-full" />
              <div className="w-1.5 h-1.5 bg-white/20 rounded-full" />
              <div className="w-1.5 h-1.5 bg-white/20 rounded-full" />
            </div>
          </div>

          <div className="text-right space-y-2">
            <p className="text-2xl font-serif italic text-white/30">Taking Care of Business</p>
            <p className="text-[11px] uppercase tracking-[0.4em] text-red-900/60 font-black">Pay It Forward Project</p>
          </div>
        </div>
      </footer>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 2px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.1);
        }
      `}</style>
    </div>
  );
}

export default function AppWrapper() {
  return (
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}
