import React, { useState, useEffect, createContext, useContext } from 'react';
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  signInAnonymously,
  signOut, 
  User as FirebaseUser 
} from 'firebase/auth';
import { 
  collection, 
  doc, 
  getDoc, 
  setDoc, 
  onSnapshot, 
  query, 
  where, 
  orderBy, 
  addDoc, 
  updateDoc, 
  Timestamp,
  serverTimestamp
} from 'firebase/firestore';
import { 
  ShoppingCart, 
  History, 
  User as UserIcon, 
  LogOut, 
  Plus, 
  Minus, 
  Trash2, 
  Star, 
  Package, 
  Truck, 
  CheckCircle, 
  CheckCircle2,
  XCircle, 
  Clock, 
  ChevronRight, 
  Settings, 
  Tag, 
  Search,
  Bike,
  MapPin,
  MessageSquare,
  PlusCircle,
  Edit,
  Save,
  X,
  ExternalLink,
  Bell
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { toast, Toaster } from 'sonner';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import { User, Product, Order, OrderItem, Coupon, Review, UserRole, OrderStatus, PaymentMethod } from './types';
import ErrorBoundary from './components/ErrorBoundary';
import { cn } from './lib/utils';
import { Endereco } from './types';

import { GoogleMap, Marker, useLoadScript } from '@react-google-maps/api';

// --- Constants & Utilities ---

const ORIGEM = { lat: -23.5505, lng: -46.6333 };

function haversine(c1: { lat: number; lng: number }, c2: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = (c2.lat - c1.lat) * Math.PI / 180;
  const dLng = (c2.lng - c1.lng) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2
          + Math.cos(c1.lat*Math.PI/180) * Math.cos(c2.lat*Math.PI/180) * Math.sin(dLng/2)**2;
  return +(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a))).toFixed(2);
}

function taxaPorDistancia(km: number) {
  if (km <= 2) return 5.90;
  if (km <= 4) return 7.90;
  if (km <= 7) return 12.90;
  return 17.90;
}

function zonaLabel(km: number) {
  if (km <= 2) return "Zona 1 (até 2km)";
  if (km <= 4) return "Zona 2 (2–4km)";
  if (km <= 7) return "Zona 3 (4–7km)";
  return "Zona 4 (7km+)";
}

// --- Context ---
interface AuthContextType {
  user: User | null;
  firebaseUser: FirebaseUser | null;
  loading: boolean;
  login: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};

// --- Components ---

const Button = ({ className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button 
    className={cn(
      "px-4 py-2 rounded-lg font-medium transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none",
      className
    )} 
    {...props} 
  />
);

const Card = ({ className, children, onClick }: { className?: string; children: React.ReactNode; onClick?: () => void }) => (
  <div 
    onClick={onClick}
    className={cn("bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden", className)}
  >
    {children}
  </div>
);

// --- Main App ---

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <MainLayout />
      </AuthProvider>
    </ErrorBoundary>
  );
}

function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Safety timeout to prevent infinite loading
    const timeoutId = setTimeout(() => {
      setLoading(prev => {
        if (prev) {
          console.warn("Auth loading timed out. Forcing loading to false.");
          return false;
        }
        return prev;
      });
    }, 8000);

    const unsubscribe = onAuthStateChanged(auth, async (fUser) => {
      console.log("Auth state changed:", fUser?.uid || "No user");
      
      if (!fUser) {
        try {
          await signInAnonymously(auth);
          return; // Wait for the next onAuthStateChanged trigger
        } catch (error) {
          console.error("Error signing in anonymously:", error);
          setLoading(false);
          clearTimeout(timeoutId);
          return;
        }
      }

      setFirebaseUser(fUser);
      
      if (fUser) {
        try {
          // Use a timeout for the getDoc call as well
          const userDocPromise = getDoc(doc(db, 'users', fUser.uid));
          const timeoutPromise = new Promise((_, reject) => 
            setTimeout(() => reject(new Error("Firestore timeout")), 5000)
          );
          
          const userDoc = await Promise.race([userDocPromise, timeoutPromise]) as any;
          
          if (userDoc && userDoc.exists()) {
            setUser(userDoc.data() as User);
          } else if (userDoc) {
            // Create initial user profile
            const newUser: User = {
              uid: fUser.uid,
              nome: fUser.displayName || 'Usuário',
              email: fUser.email || '',
              tipo_perfil: 'cliente',
              criado_em: serverTimestamp()
            };
            await setDoc(doc(db, 'users', fUser.uid), newUser);
            setUser(newUser);
          }
        } catch (error) {
          console.error("Error fetching user profile:", error);
          // If we can't fetch profile, at least we have the firebase user
          // We'll treat them as a basic client for now
          setUser({
            uid: fUser.uid,
            nome: fUser.displayName || 'Usuário',
            email: fUser.email || '',
            tipo_perfil: 'cliente',
            criado_em: Timestamp.now()
          });
        }
      } else {
        setUser(null);
      }
      
      setLoading(false);
      clearTimeout(timeoutId);
    });

    return () => {
      unsubscribe();
      clearTimeout(timeoutId);
    };
  }, []);

  const login = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error('Login error:', error);
    }
  };

  const logout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Logout error:', error);
    }
  };

  return (
    <AuthContext.Provider value={{ user, firebaseUser, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

function MainLayout() {
  const { user, loading, login } = useAuth();
  const [view, setView] = useState<'catalog' | 'cart' | 'orders' | 'admin' | 'driver' | 'addresses'>('catalog');
  const [cart, setCart] = useState<OrderItem[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);

  // Real-time notifications for orders
  useEffect(() => {
    if (!user) return;
    
    // Request notification permission
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }

    const showPushNotification = (title: string, body: string) => {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, { body, icon: '/favicon.ico' });
      }
    };

    let q;
    if (user.tipo_perfil === 'admin') {
      q = query(collection(db, 'orders'), where('status', '==', 'pendente'));
    } else if (user.tipo_perfil === 'entregador') {
      q = query(collection(db, 'orders'), where('status', 'in', ['pendente', 'em_preparo']), where('id_entregador', '==', null));
    } else {
      q = query(collection(db, 'orders'), where('id_cliente', '==', user.uid));
    }

    const unsubscribe = onSnapshot(q, (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        const order = change.doc.data() as Order;
        
        if (change.type === 'added' && !snapshot.metadata.fromCache) {
          if (user.tipo_perfil === 'admin') {
            toast.success('Novo pedido recebido!', { description: `Pedido de ${order.total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}` });
            showPushNotification('Novo Pedido!', 'Um novo pedido acabou de chegar.');
          } else if (user.tipo_perfil === 'entregador') {
            toast.info('Nova entrega disponível!', { description: order.endereco_entrega });
            showPushNotification('Nova Entrega!', 'Um pedido está pronto para entrega.');
          }
        } else if (change.type === 'modified' && !snapshot.metadata.fromCache) {
          if (user.tipo_perfil === 'cliente') {
            const statusMap: Record<string, string> = {
              'em_preparo': 'Seu pedido está sendo preparado!',
              'saiu_entrega': 'Seu pedido saiu para entrega!',
              'entregue': 'Seu pedido foi entregue!',
              'cancelado': 'Seu pedido foi cancelado.'
            };
            const msg = statusMap[order.status];
            if (msg) {
              toast.info(msg);
              showPushNotification('Atualização do Pedido', msg);
            }
          }
        }
      });
    });

    return unsubscribe;
  }, [user]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-orange-50 gap-6">
        <motion.div 
          animate={{ rotate: 360 }}
          transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
        >
          <Bike className="w-12 h-12 text-orange-600" />
        </motion.div>
        <div className="text-center">
          <p className="text-orange-600 font-bold animate-pulse">Carregando Sabor Express...</p>
          <button 
            onClick={() => {
              console.warn("Manual override of loading state");
              // We can't directly set loading to false here because it's in useAuth
              // But we can reload the page or just wait for the timeout
              window.location.reload();
            }}
            className="mt-4 text-xs text-gray-400 underline hover:text-orange-600 transition-colors"
          >
            Se demorar muito, clique aqui para recarregar
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-orange-50 p-6 text-center">
        <p className="text-orange-600 font-bold animate-pulse">Iniciando sessão...</p>
      </div>
    );
  }

  const addToCart = (product: Product) => {
    setCart(prev => {
      const existing = prev.find(item => item.id_produto === product.id);
      if (existing) {
        return prev.map(item => 
          item.id_produto === product.id 
            ? { ...item, quantidade: item.quantidade + 1 } 
            : item
        );
      }
      toast.success(`${product.nome} adicionado ao carrinho`);
      return [...prev, {
        id_produto: product.id,
        nome: product.nome,
        quantidade: 1,
        preco_unitario: product.preco,
        observacao: ''
      }];
    });
  };

  const updateObservation = (productId: string, observation: string) => {
    setCart(prev => prev.map(item => 
      item.id_produto === productId ? { ...item, observacao: observation } : item
    ));
  };

  const removeFromCart = (productId: string) => {
    setCart(prev => prev.filter(item => item.id_produto !== productId));
  };

  const updateQuantity = (productId: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.id_produto === productId) {
        const newQty = Math.max(1, item.quantidade + delta);
        return { ...item, quantidade: newQty };
      }
      return item;
    }));
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-24 font-sans">
      <Toaster position="top-center" richColors />
      {/* Header */}
      <header className="bg-white border-b border-gray-100 sticky top-0 z-40 px-4 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black text-orange-600">Sabor Express</h1>
          <p className="text-xs text-gray-500 font-medium uppercase tracking-wider">
            {user.tipo_perfil === 'admin' ? 'Painel Administrativo' : user.tipo_perfil === 'entregador' ? 'Painel Entregador' : 'Cardápio'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {user.tipo_perfil === 'admin' && (
            <button 
              onClick={() => setView('admin')}
              className={cn("p-2 rounded-full transition-colors", view === 'admin' ? "bg-orange-100 text-orange-600" : "text-gray-400")}
            >
              <Settings className="w-6 h-6" />
            </button>
          )}
          {user.tipo_perfil === 'entregador' && (
            <button 
              onClick={() => setView('driver')}
              className={cn("p-2 rounded-full transition-colors", view === 'driver' ? "bg-orange-100 text-orange-600" : "text-gray-400")}
            >
              <Bike className="w-6 h-6" />
            </button>
          )}
          <div className="relative group">
            <div className="w-10 h-10 bg-gray-100 rounded-full flex items-center justify-center overflow-hidden border-2 border-white shadow-sm cursor-pointer">
              <UserIcon className="w-6 h-6 text-gray-400" />
            </div>
            <div className="absolute right-0 mt-2 w-48 bg-white rounded-xl shadow-xl border border-gray-100 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50">
              <div className="p-2">
                <p className="text-[10px] font-bold text-gray-400 uppercase mb-2 px-2">Trocar Perfil (Demo)</p>
                {['cliente', 'admin', 'entregador'].map(role => (
                  <button
                    key={role}
                    onClick={async () => {
                      try {
                        await updateDoc(doc(db, 'users', user.uid), { tipo_perfil: role });
                        toast.success(`Perfil alterado para ${role}`);
                        if (role === 'admin') setView('admin');
                        else if (role === 'entregador') setView('driver');
                        else setView('catalog');
                      } catch (error) {
                        handleFirestoreError(error, OperationType.UPDATE, 'users');
                      }
                    }}
                    className={cn(
                      "w-full text-left px-4 py-2 text-sm font-medium rounded-lg transition-colors",
                      user.tipo_perfil === role ? "bg-orange-50 text-orange-600" : "hover:bg-gray-50 text-gray-700"
                    )}
                  >
                    {role.charAt(0).toUpperCase() + role.slice(1)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto p-4">
        <AnimatePresence mode="wait">
          {view === 'catalog' && (
            <CatalogView key="catalog" onAddToCart={addToCart} />
          )}
          {view === 'cart' && (
            <CartView 
              key="cart" 
              items={cart} 
              selectedAddressId={selectedAddressId}
              onUpdateQty={updateQuantity} 
              onUpdateObs={updateObservation}
              onRemove={removeFromCart} 
              onSuccess={() => {
                setCart([]);
                setView('orders');
                toast.success('Pedido realizado com sucesso!');
              }}
              onSelectAddress={() => setView('addresses')}
            />
          )}
          {view === 'orders' && (
            <OrdersView key="orders" />
          )}
          {view === 'admin' && (
            <AdminDashboard key="admin" />
          )}
          {view === 'driver' && (
            <DriverDashboard key="driver" />
          )}
          {view === 'addresses' && (
            <AddressesView 
              key="addresses" 
              selectedId={selectedAddressId} 
              onSelect={(id) => {
                setSelectedAddressId(id);
                setView('cart');
              }} 
            />
          )}
        </AnimatePresence>
      </main>

      {/* Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 px-6 py-4 flex items-center justify-between z-50 shadow-[0_-4px_20px_rgba(0,0,0,0.05)]">
        <NavButton 
          active={view === 'catalog'} 
          onClick={() => setView('catalog')} 
          icon={<Search className="w-6 h-6" />} 
          label="Início" 
        />
        <NavButton 
          active={view === 'orders'} 
          onClick={() => setView('orders')} 
          icon={<History className="w-6 h-6" />} 
          label="Pedidos" 
        />
        <NavButton 
          active={view === 'addresses'} 
          onClick={() => setView('addresses')} 
          icon={<MapPin className="w-6 h-6" />} 
          label="Endereços" 
        />
        <div className="relative">
          <NavButton 
            active={view === 'cart'} 
            onClick={() => setView('cart')} 
            icon={<ShoppingCart className="w-6 h-6" />} 
            label="Carrinho" 
          />
          {cart.length > 0 && (
            <span className="absolute -top-1 -right-1 bg-orange-600 text-white text-[10px] font-bold w-5 h-5 flex items-center justify-center rounded-full border-2 border-white">
              {cart.reduce((acc, item) => acc + item.quantidade, 0)}
            </span>
          )}
        </div>
        <button 
          onClick={() => auth.signOut()}
          className="flex flex-col items-center gap-1 text-gray-400 hover:text-red-500 transition-colors"
        >
          <LogOut className="w-6 h-6" />
          <span className="text-[10px] font-bold uppercase">Sair</span>
        </button>
      </nav>
    </div>
  );
}

function NavButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "flex flex-col items-center gap-1 transition-all",
        active ? "text-orange-600 scale-110" : "text-gray-400 hover:text-gray-600"
      )}
    >
      {icon}
      <span className="text-[10px] font-bold uppercase">{label}</span>
    </button>
  );
}

// --- Views ---

function CatalogView({ onAddToCart }: { onAddToCart: (p: Product) => void }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<string>('Todos');

  useEffect(() => {
    const q = query(collection(db, 'products'), where('disponivel', '==', true));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Product));
      setProducts(list);
      setLoading(false);

      // Seed if empty
      if (list.length === 0) {
        seedProducts();
      }
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'products'));
    return unsubscribe;
  }, []);

  const seedProducts = async () => {
    const initialProducts = [
      { nome: 'X-Burgão Duplo', descricao: 'Dois hambúrgueres artesanais, queijo cheddar, bacon crocante e molho especial', preco: 32.90, categoria: 'Lanches', foto_url: '🍔', disponivel: true, atualizado_em: serverTimestamp() },
      { nome: 'Batata Frita Grande', descricao: 'Batatas crocantes temperadas com sal e ervas', preco: 18.90, categoria: 'Lanches', foto_url: '🍟', disponivel: true, atualizado_em: serverTimestamp() },
      { nome: 'Coca-Cola 600ml', descricao: 'Gelada e refrescante', preco: 9.90, categoria: 'Bebidas', foto_url: '🥤', disponivel: true, atualizado_em: serverTimestamp() },
      { nome: 'Suco de Laranja', descricao: '100% natural, espremido na hora', preco: 14.90, categoria: 'Bebidas', foto_url: '🍊', disponivel: true, atualizado_em: serverTimestamp() },
      { nome: 'Pizza Margherita', descricao: 'Molho de tomate artesanal, muçarela fresca e manjericão', preco: 49.90, categoria: 'Pizzas', foto_url: '🍕', disponivel: true, atualizado_em: serverTimestamp() },
    ];
    for (const p of initialProducts) {
      await addDoc(collection(db, 'products'), p);
    }
  };

  const categories = ['Todos', ...new Set(products.map(p => p.categoria))];
  const filtered = category === 'Todos' ? products : products.filter(p => p.categoria === category);

  return (
    <motion.div 
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 20 }}
      className="space-y-6"
    >
      {/* Categories */}
      <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
        {categories.map(cat => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            className={cn(
              "px-4 py-2 rounded-full text-sm font-bold whitespace-nowrap transition-all",
              category === cat ? "bg-orange-600 text-white shadow-lg shadow-orange-100" : "bg-white text-gray-500 border border-gray-100"
            )}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map(product => (
          <Card key={product.id} className="flex p-4 gap-4 items-center">
            <div className="w-20 h-20 bg-orange-50 rounded-2xl flex items-center justify-center text-4xl shadow-inner">
              {product.foto_url || '🍽️'}
            </div>
            <div className="flex-1">
              <h3 className="font-bold text-gray-900">{product.nome}</h3>
              <p className="text-xs text-gray-500 line-clamp-2 mb-2">{product.descricao}</p>
              <div className="flex items-center justify-between">
                <span className="font-black text-orange-600">
                  {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(product.preco)}
                </span>
                <button 
                  onClick={() => onAddToCart(product)}
                  className="bg-orange-600 text-white p-2 rounded-xl shadow-md shadow-orange-100 hover:bg-orange-700 active:scale-90 transition-all"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </motion.div>
  );
}

function CartView({ 
  items, 
  selectedAddressId,
  onUpdateQty, 
  onUpdateObs, 
  onRemove, 
  onSuccess,
  onSelectAddress
}: { 
  items: OrderItem[]; 
  selectedAddressId: string | null;
  onUpdateQty: (id: string, d: number) => void; 
  onUpdateObs: (id: string, obs: string) => void; 
  onRemove: (id: string) => void; 
  onSuccess: () => void;
  onSelectAddress: () => void;
}) {
  const { user } = useAuth();
  const [addresses, setAddresses] = useState<Endereco[]>([]);
  const [payment, setPayment] = useState<PaymentMethod>('cartao');
  const [couponCode, setCouponCode] = useState('');
  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [isOrdering, setIsOrdering] = useState(false);

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'addresses'), where('id_usuario', '==', user.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setAddresses(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Endereco)));
    });
    return unsubscribe;
  }, [user]);

  const selectedAddress = addresses.find(a => a.id === selectedAddressId) || addresses.find(a => a.principal);
  const distance = selectedAddress ? haversine(ORIGEM, selectedAddress.coordenadas) : 0;
  const deliveryFee = selectedAddress ? taxaPorDistancia(distance) : 0;

  const subtotal = items.reduce((acc, item) => acc + (item.preco_unitario * item.quantidade), 0);
  const discount = coupon ? (subtotal * coupon.percentual_desconto / 100) : 0;
  const total = subtotal + deliveryFee - discount;

  const applyCoupon = async () => {
    if (!couponCode) return;
    try {
      const q = query(collection(db, 'coupons'), where('codigo', '==', couponCode.toUpperCase()), where('ativo', '==', true));
      const snap = await getDoc(doc(db, 'coupons', couponCode.toUpperCase())); // Simplified for demo
      // In a real app, we'd use a query or a specific doc ID
      toast.info('Validando cupom...');
      
      // Mock validation for demo
      if (couponCode.toUpperCase() === 'PROMO10') {
        setCoupon({ id: '1', codigo: 'PROMO10', percentual_desconto: 10, ativo: true, validade: null });
        toast.success('Cupom aplicado!');
      } else {
        toast.error('Cupom inválido ou expirado');
      }
    } catch (error) {
      console.error(error);
    }
  };

  const handleOrder = async () => {
    if (!selectedAddress) return toast.error('Selecione um endereço de entrega');
    setIsOrdering(true);
    try {
      const newOrder: Omit<Order, 'id'> = {
        id_cliente: user!.uid,
        id_entregador: null,
        status: 'pendente',
        subtotal,
        taxa_entrega: deliveryFee,
        desconto: discount,
        total,
        metodo_pagamento: payment,
        endereco_entrega: `${selectedAddress.logradouro}, ${selectedAddress.numero} - ${selectedAddress.bairro}`,
        coordenadas_entrega: selectedAddress.coordenadas,
        distancia_km: distance,
        items,
        id_cupom: coupon?.id || null,
        criado_em: serverTimestamp(),
        atualizado_em: serverTimestamp()
      };
      await addDoc(collection(db, 'orders'), newOrder);
      onSuccess();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'orders');
    } finally {
      setIsOrdering(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="w-24 h-24 bg-gray-100 rounded-full flex items-center justify-center mb-6">
          <ShoppingCart className="w-12 h-12 text-gray-300" />
        </div>
        <h2 className="text-2xl font-black text-gray-900 mb-2">Seu carrinho está vazio</h2>
        <p className="text-gray-500 max-w-xs">Explore nosso cardápio e adicione delícias ao seu carrinho.</p>
      </div>
    );
  }

  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="space-y-6 pb-12"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-black text-gray-900">Meu Carrinho</h2>
        <span className="text-xs font-bold text-orange-600 bg-orange-50 px-3 py-1 rounded-full">
          {items.length} {items.length === 1 ? 'item' : 'itens'}
        </span>
      </div>

      {/* Address Selection */}
      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin className="w-5 h-5 text-orange-600" />
            <h3 className="font-bold text-sm">Endereço de Entrega</h3>
          </div>
          <button onClick={onSelectAddress} className="text-xs font-bold text-orange-600 hover:underline">
            Alterar
          </button>
        </div>
        {selectedAddress ? (
          <div className="bg-orange-50/50 p-3 rounded-xl border border-orange-100">
            <p className="text-sm font-bold text-gray-900">{selectedAddress.logradouro}, {selectedAddress.numero}</p>
            <p className="text-xs text-gray-500">{selectedAddress.bairro}</p>
            <div className="flex items-center gap-2 mt-2">
              <span className="text-[10px] font-black uppercase text-orange-600 bg-white px-2 py-0.5 rounded-md border border-orange-100">
                {zonaLabel(distance)}
              </span>
              <span className="text-[10px] font-bold text-gray-400">
                {distance}km de distância
              </span>
            </div>
          </div>
        ) : (
          <Button onClick={onSelectAddress} className="w-full bg-gray-100 text-gray-600 text-sm">
            Selecionar Endereço
          </Button>
        )}
      </Card>

      <div className="space-y-4">
        {items.map(item => (
          <Card key={item.id_produto} className="p-4">
            <div className="flex gap-4">
              <div className="w-16 h-16 bg-gray-50 rounded-xl flex items-center justify-center text-2xl">
                🍽️
              </div>
              <div className="flex-1">
                <div className="flex justify-between items-start">
                  <h4 className="font-bold text-gray-900">{item.nome}</h4>
                  <button onClick={() => onRemove(item.id_produto)} className="text-gray-300 hover:text-red-500">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-sm font-black text-orange-600">
                  {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(item.preco_unitario)}
                </p>
                
                <div className="flex items-center justify-between mt-3">
                  <div className="flex items-center gap-3 bg-gray-50 rounded-lg p-1">
                    <button 
                      onClick={() => onUpdateQty(item.id_produto, -1)}
                      className="w-8 h-8 flex items-center justify-center rounded-md bg-white shadow-sm text-gray-600 hover:text-orange-600"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="font-bold text-sm w-4 text-center">{item.quantidade}</span>
                    <button 
                      onClick={() => onUpdateQty(item.id_produto, 1)}
                      className="w-8 h-8 flex items-center justify-center rounded-md bg-orange-600 shadow-sm text-white hover:bg-orange-700"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
            <div className="mt-4">
              <input 
                type="text" 
                placeholder="Alguma observação? (ex: sem cebola)"
                value={item.observacao}
                onChange={(e) => onUpdateObs(item.id_produto, e.target.value)}
                className="w-full bg-gray-50 border-none rounded-xl px-4 py-2 text-xs focus:ring-2 focus:ring-orange-100 outline-none"
              />
            </div>
          </Card>
        ))}
      </div>

      {/* Coupon */}
      <Card className="p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Tag className="w-5 h-5 text-orange-600" />
          <h3 className="font-bold text-sm">Cupom de Desconto</h3>
        </div>
        <div className="flex gap-2">
          <input 
            type="text" 
            placeholder="Digite o código"
            value={couponCode}
            onChange={(e) => setCouponCode(e.target.value)}
            className="flex-1 bg-gray-50 border-none rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-orange-100 outline-none"
          />
          <Button onClick={applyCoupon} className="bg-gray-900 text-white px-6">
            Aplicar
          </Button>
        </div>
        {coupon && (
          <div className="flex items-center justify-between bg-green-50 p-2 rounded-lg border border-green-100">
            <span className="text-xs font-bold text-green-700">Cupom {coupon.codigo} aplicado!</span>
            <button onClick={() => setCoupon(null)} className="text-green-700">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </Card>

      {/* Payment */}
      <Card className="p-4 space-y-3">
        <h3 className="font-bold text-sm">Forma de Pagamento</h3>
        <div className="grid grid-cols-3 gap-2">
          {(['pix', 'cartao', 'dinheiro'] as PaymentMethod[]).map(m => (
            <button
              key={m}
              onClick={() => setPayment(m)}
              className={cn(
                "py-3 rounded-xl text-xs font-bold border transition-all",
                payment === m ? "bg-orange-600 text-white border-orange-600 shadow-md" : "bg-white text-gray-500 border-gray-100"
              )}
            >
              {m.charAt(0).toUpperCase() + m.slice(1)}
            </button>
          ))}
        </div>
      </Card>

      {/* Summary */}
      <Card className="p-6 space-y-4 bg-orange-600 text-white border-none shadow-2xl shadow-orange-200">
        <div className="space-y-2">
          <div className="flex justify-between text-sm font-medium opacity-90">
            <span>Subtotal</span>
            <span>{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(subtotal)}</span>
          </div>
          <div className="flex justify-between text-sm font-medium opacity-90">
            <span>Taxa de Entrega</span>
            <span>{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(deliveryFee)}</span>
          </div>
          {discount > 0 && (
            <div className="flex justify-between text-sm font-bold text-orange-100">
              <span>Desconto</span>
              <span>-{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(discount)}</span>
            </div>
          )}
        </div>
        <div className="h-px bg-white/20 my-4" />
        <div className="flex justify-between text-2xl font-black">
          <span>Total</span>
          <span>{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(total)}</span>
        </div>
        <Button 
          disabled={isOrdering}
          onClick={handleOrder}
          className="w-full bg-white text-orange-600 py-5 mt-6 text-lg font-black shadow-xl hover:bg-orange-50 active:scale-95"
        >
          {isOrdering ? 'Processando...' : 'Confirmar Pedido'}
        </Button>
      </Card>
    </motion.div>
  );
}

function OrdersView() {
  const { user } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewingOrder, setReviewingOrder] = useState<Order | null>(null);

  useEffect(() => {
    const q = query(
      collection(db, 'orders'), 
      where('id_cliente', '==', user!.uid),
      orderBy('criado_em', 'desc')
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setOrders(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Order)));
      setLoading(false);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'orders'));
    return unsubscribe;
  }, [user]);

  // Removed auto-advance simulation because we now have a real Driver Dashboard
  useEffect(() => {
    // Empty effect to keep the hook structure if needed, or just remove it.
  }, []);

  const getStatusIcon = (status: OrderStatus) => {
    switch (status) {
      case 'pendente': return <Clock className="w-5 h-5 text-gray-400" />;
      case 'em_preparo': return <Package className="w-5 h-5 text-blue-500" />;
      case 'saiu_entrega': return <Truck className="w-5 h-5 text-orange-500" />;
      case 'entregue': return <CheckCircle className="w-5 h-5 text-green-500" />;
      case 'cancelado': return <XCircle className="w-5 h-5 text-red-500" />;
    }
  };

  const getStatusLabel = (status: OrderStatus) => {
    switch (status) {
      case 'pendente': return 'Aguardando';
      case 'em_preparo': return 'Preparando';
      case 'saiu_entrega': return 'Em Rota';
      case 'entregue': return 'Entregue';
      case 'cancelado': return 'Cancelado';
    }
  };

  const OrderTimeline = ({ status }: { status: OrderStatus }) => {
    const steps = [
      { id: 'pendente', label: 'Aguardando', icon: Clock },
      { id: 'em_preparo', label: 'Preparando', icon: Package },
      { id: 'saiu_entrega', label: 'Em Rota', icon: Truck },
      { id: 'entregue', label: 'Entregue', icon: CheckCircle }
    ];

    if (status === 'cancelado') {
      return (
        <div className="flex items-center gap-2 text-red-500 bg-red-50 p-3 rounded-xl mt-4">
          <XCircle className="w-5 h-5" />
          <span className="font-bold text-sm">Pedido Cancelado</span>
        </div>
      );
    }

    const currentIdx = steps.findIndex(s => s.id === status);

    return (
      <div className="relative flex justify-between items-center mt-6 mb-8 px-2">
        <div className="absolute left-0 right-0 top-1/2 h-1 bg-gray-100 -z-10 -translate-y-1/2 rounded-full" />
        <div 
          className="absolute left-0 top-1/2 h-1 bg-orange-500 -z-10 -translate-y-1/2 rounded-full transition-all duration-500" 
          style={{ width: `${(currentIdx / (steps.length - 1)) * 100}%` }} 
        />
        
        {steps.map((step, idx) => {
          const Icon = step.icon;
          const isActive = idx === currentIdx;
          const isPast = idx < currentIdx;
          
          return (
            <div key={step.id} className="flex flex-col items-center gap-2 relative">
              <div className={cn(
                "w-8 h-8 rounded-full flex items-center justify-center transition-all duration-500",
                isActive ? "bg-orange-600 text-white shadow-[0_0_0_4px_rgba(234,88,12,0.2)]" : 
                isPast ? "bg-orange-500 text-white" : "bg-white border-2 border-gray-200 text-gray-300"
              )}>
                <Icon className="w-4 h-4" />
                {isActive && (
                  <span className="absolute inset-0 rounded-full border-2 border-orange-600 animate-ping opacity-75" />
                )}
              </div>
              <span className={cn(
                "text-[10px] font-bold uppercase tracking-widest absolute -bottom-5 whitespace-nowrap",
                isActive ? "text-orange-600" : isPast ? "text-gray-600" : "text-gray-300"
              )}>
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-6"
    >
      <h2 className="text-2xl font-black text-gray-900">Meus Pedidos</h2>
      <div className="space-y-4">
        {orders.map(order => (
          <Card key={order.id} className="p-4">
            <div className="flex justify-between items-start mb-4">
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">Pedido #{order.id.slice(0, 6)}</p>
                <div className="flex items-center gap-2">
                  {getStatusIcon(order.status)}
                  <span className="font-bold text-sm">{getStatusLabel(order.status)}</span>
                </div>
              </div>
              <div className="text-right">
                <p className="text-xs text-gray-500 mb-1">
                  {order.criado_em instanceof Timestamp ? order.criado_em.toDate().toLocaleDateString('pt-BR') : 'Hoje'}
                </p>
                <p className="font-black text-orange-600">
                  {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(order.total)}
                </p>
              </div>
            </div>
            
            <OrderTimeline status={order.status} />

            <div className="bg-gray-50 rounded-xl p-3 mb-3">
              <p className="text-xs text-gray-600 line-clamp-1">
                {order.items.map(i => `${i.quantidade}x ${i.nome}`).join(', ')}
              </p>
            </div>
            {order.status === 'entregue' && (
              <Button 
                onClick={() => setReviewingOrder(order)}
                className="w-full bg-gray-100 text-gray-600 py-2 rounded-xl text-xs font-black uppercase tracking-widest hover:bg-orange-50 hover:text-orange-600 transition-all"
              >
                Avaliar Pedido
              </Button>
            )}
          </Card>
        ))}
      </div>

      <AnimatePresence>
        {reviewingOrder && (
          <ReviewModal 
            order={reviewingOrder} 
            onClose={() => setReviewingOrder(null)} 
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function ReviewModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const { user } = useAuth();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!user) return;
    setSubmitting(true);
    try {
      await addDoc(collection(db, 'avaliacoes'), {
        id_pedido: order.id,
        id_cliente: user.uid,
        nota: rating,
        comentario: comment,
        criado_em: serverTimestamp()
      });
      toast.success('Obrigado pela sua avaliação!');
      onClose();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'avaliacoes');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4"
    >
      <motion.div 
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        className="bg-white w-full max-w-sm rounded-3xl p-8 shadow-2xl"
      >
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-orange-100 text-orange-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Star className="w-8 h-8 fill-current" />
          </div>
          <h3 className="text-2xl font-black text-gray-900">Avaliar Pedido</h3>
          <p className="text-gray-400 text-sm font-bold uppercase tracking-widest mt-1">#{order.id.slice(0, 6)}</p>
        </div>

        <div className="space-y-6">
          <div className="flex justify-center gap-2">
            {[1, 2, 3, 4, 5].map(star => (
              <button 
                key={star} 
                onClick={() => setRating(star)}
                className={cn(
                  "p-2 transition-all transform active:scale-90",
                  rating >= star ? "text-yellow-400" : "text-gray-200"
                )}
              >
                <Star className={cn("w-8 h-8", rating >= star ? "fill-current" : "")} />
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <label className="text-[10px] font-black uppercase text-gray-400 tracking-widest ml-1">Comentário (opcional)</label>
            <textarea 
              value={comment}
              onChange={e => setComment(e.target.value)}
              placeholder="Conte-nos o que achou..."
              className="w-full p-4 bg-gray-50 rounded-2xl border border-transparent focus:bg-white focus:border-orange-500 outline-none transition-all h-24 resize-none text-sm"
            />
          </div>

          <div className="flex gap-3">
            <Button onClick={onClose} className="flex-1 bg-gray-100 text-gray-500 py-4 rounded-2xl font-black">
              Cancelar
            </Button>
            <Button 
              onClick={handleSubmit} 
              disabled={submitting}
              className="flex-2 bg-orange-600 text-white py-4 rounded-2xl font-black shadow-xl shadow-orange-100"
            >
              {submitting ? 'Enviando...' : 'Enviar'}
            </Button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

function DriverDashboard() {
  const { user } = useAuth();
  const [availableOrders, setAvailableOrders] = useState<Order[]>([]);
  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentLocation, setCurrentLocation] = useState<{lat: number, lng: number} | null>(null);

  const { isLoaded } = useLoadScript({
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '',
  });

  useEffect(() => {
    // Fallback location (São Paulo center) in case GPS fails or is denied
    const fallbackLocation = { lat: -23.5505, lng: -46.6333 };

    if (!navigator.geolocation) {
      toast.error('Geolocalização não suportada. Usando localização simulada.');
      setCurrentLocation(fallbackLocation);
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        setCurrentLocation({
          lat: position.coords.latitude,
          lng: position.coords.longitude
        });
      },
      (error) => {
        console.error('Erro ao obter localização:', error);
        if (!currentLocation) {
          toast.error('Não foi possível obter sua localização. Usando localização simulada.');
          setCurrentLocation(fallbackLocation);
        }
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 5000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  useEffect(() => {
    if (!user) return;

    // Pedidos disponíveis (pendentes ou em preparo sem entregador)
    const qAvailable = query(
      collection(db, 'orders'), 
      where('status', 'in', ['pendente', 'em_preparo']),
      where('id_entregador', '==', null)
    );
    const unsubAvailable = onSnapshot(qAvailable, (snapshot) => {
      setAvailableOrders(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Order)));
      setLoading(false);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'orders'));

    // Minhas entregas ativas
    const qMy = query(
      collection(db, 'orders'), 
      where('id_entregador', '==', user.uid),
      where('status', 'in', ['saiu_entrega', 'em_preparo', 'entregue'])
    );
    const unsubMy = onSnapshot(qMy, (snapshot) => {
      setMyOrders(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Order)));
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'orders'));

    return () => { unsubAvailable(); unsubMy(); };
  }, [user]);

  const acceptOrder = async (orderId: string) => {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        id_entregador: user!.uid,
        status: 'em_preparo',
        atualizado_em: serverTimestamp()
      });
      toast.success('Você aceitou a entrega!');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
    }
  };

  const updateStatus = async (orderId: string, status: OrderStatus) => {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status,
        atualizado_em: serverTimestamp()
      });
      toast.success(`Status atualizado: ${status}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
    }
  };

  if (loading) return <div className="flex justify-center p-20"><div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-orange-600"></div></div>;

  const activeDeliveries = myOrders.filter(o => o.status !== 'entregue');
  const finishedDeliveries = myOrders.filter(o => o.status === 'entregue');

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const earningsToday = finishedDeliveries.reduce((acc, order) => {
    const orderDate = order.criado_em instanceof Timestamp ? order.criado_em.toDate() : new Date();
    if (orderDate >= today) {
      return acc + order.taxa_entrega;
    }
    return acc;
  }, 0);

  const deliveriesToday = finishedDeliveries.filter(order => {
    const orderDate = order.criado_em instanceof Timestamp ? order.criado_em.toDate() : new Date();
    return orderDate >= today;
  }).length;

  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371; // Radius of the earth in km
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a = 
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * 
      Math.sin(dLon / 2) * Math.sin(dLon / 2); 
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)); 
    return R * c; // Distance in km
  };

  const sortedAvailable = [...availableOrders].map(order => {
    let dist = order.distancia_km || 0;
    if (currentLocation && order.coordenadas_entrega) {
      dist = calculateDistance(currentLocation.lat, currentLocation.lng, order.coordenadas_entrega.lat, order.coordenadas_entrega.lng);
    }
    return { ...order, driverDist: dist };
  }).sort((a, b) => a.driverDist - b.driverDist);

  const openRoute = (order: Order) => {
    if (order.coordenadas_entrega) {
      let origin = '';
      if (currentLocation) {
        origin = `&origin=${currentLocation.lat},${currentLocation.lng}`;
      }
      window.open(`https://www.google.com/maps/dir/?api=1${origin}&destination=${order.coordenadas_entrega.lat},${order.coordenadas_entrega.lng}`, '_blank');
    } else {
      window.open(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(order.endereco_entrega)}`, '_blank');
    }
  };

  return (
    <div className="space-y-8 pb-12">
      <div className="bg-gray-900 rounded-3xl p-8 text-white shadow-2xl relative overflow-hidden">
        <div className="relative z-10">
          <h2 className="text-3xl font-black mb-2">Olá, {user?.nome.split(' ')[0]}!</h2>
          <p className="text-gray-400 font-bold uppercase tracking-widest text-xs">Painel do Entregador</p>
          <div className="flex gap-4 mt-6">
            <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 flex-1 border border-white/10">
              <p className="text-[10px] font-black uppercase text-gray-400 mb-1">Ganhos Hoje</p>
              <p className="text-2xl font-black text-green-400">{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(earningsToday)}</p>
            </div>
            <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 flex-1 border border-white/10">
              <p className="text-[10px] font-black uppercase text-gray-400 mb-1">Entregas Hoje</p>
              <p className="text-2xl font-black">{deliveriesToday}</p>
            </div>
          </div>
        </div>
        <Bike className="absolute -right-10 -bottom-10 w-48 h-48 text-white/5 rotate-12" />
      </div>

      {/* Real Map */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xl font-black text-gray-900 flex items-center gap-2">
            <MapPin className="w-6 h-6 text-blue-600" /> Mapa de Entregas
          </h3>
          <span className="flex items-center gap-2 text-xs font-bold text-green-600 bg-green-50 px-3 py-1 rounded-full">
            <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" /> GPS Ativo
          </span>
        </div>
        <div className="w-full h-64 bg-gray-200 rounded-3xl overflow-hidden relative border-4 border-white shadow-xl">
          {isLoaded && currentLocation ? (
            <GoogleMap
              mapContainerStyle={{ width: '100%', height: '100%' }}
              center={currentLocation}
              zoom={14}
              options={{ disableDefaultUI: true, zoomControl: true }}
            >
              {/* Driver Location */}
              <Marker 
                position={currentLocation} 
                icon={{
                  url: 'https://cdn-icons-png.flaticon.com/512/3063/3063822.png',
                  scaledSize: new window.google.maps.Size(40, 40)
                }}
              />
              {/* Active Delivery Destinations */}
              {activeDeliveries.map(order => order.coordenadas_entrega && (
                <Marker 
                  key={order.id}
                  position={order.coordenadas_entrega}
                  icon={{
                    url: 'https://cdn-icons-png.flaticon.com/512/2555/2555572.png',
                    scaledSize: new window.google.maps.Size(32, 32)
                  }}
                />
              ))}
            </GoogleMap>
          ) : (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="bg-white/80 backdrop-blur-sm p-4 rounded-2xl text-center shadow-lg">
                <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-orange-600 mx-auto mb-2"></div>
                <p className="text-xs font-bold text-gray-900">Obtendo localização GPS...</p>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="space-y-6">
        <h3 className="text-xl font-black text-gray-900 flex items-center gap-2">
          <Truck className="w-6 h-6 text-orange-600" /> Minhas Entregas Ativas
        </h3>
        {activeDeliveries.map(order => (
          <Card key={order.id} className="p-6 border-l-8 border-l-orange-600 shadow-xl shadow-orange-50">
            <div className="flex justify-between items-start mb-6">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-black text-gray-300 uppercase tracking-widest">#{order.id.slice(0, 6)}</span>
                  <span className="bg-orange-100 text-orange-600 text-[10px] font-black uppercase px-2 py-1 rounded-lg tracking-widest">
                    {order.status}
                  </span>
                </div>
                <h4 className="font-black text-lg text-gray-900 leading-tight mb-1">{order.endereco_entrega}</h4>
                <div className="flex items-center gap-3 text-gray-400">
                  <div className="flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    <span className="text-[10px] font-bold uppercase">{order.distancia_km}km</span>
                  </div>
                </div>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-black text-gray-400 uppercase mb-1">Taxa</p>
                <p className="font-black text-orange-600 text-xl">
                  {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(order.taxa_entrega)}
                </p>
              </div>
            </div>

            <div className="flex gap-3">
              <Button onClick={() => openRoute(order)} className="bg-blue-100 text-blue-600 py-4 rounded-2xl font-black px-4">
                <MapPin className="w-5 h-5" />
              </Button>
              {order.status === 'em_preparo' && (
                <Button onClick={() => updateStatus(order.id, 'saiu_entrega')} className="flex-1 bg-orange-600 text-white py-4 rounded-2xl font-black">
                  Sair para Entrega
                </Button>
              )}
              {order.status === 'saiu_entrega' && (
                <Button onClick={() => updateStatus(order.id, 'entregue')} className="flex-1 bg-green-600 text-white py-4 rounded-2xl font-black flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-6 h-6" /> Confirmar Entrega
                </Button>
              )}
            </div>
          </Card>
        ))}
        {activeDeliveries.length === 0 && (
          <div className="bg-white p-12 rounded-3xl border border-dashed border-gray-200 text-center">
            <p className="text-gray-400 font-bold italic">Nenhuma entrega ativa.</p>
          </div>
        )}
      </section>

      <section className="space-y-6">
        <h3 className="text-xl font-black text-gray-900 flex items-center gap-2">
          <Plus className="w-6 h-6 text-blue-600" /> Pedidos Disponíveis
        </h3>
        {sortedAvailable.map((order, index) => (
          <Card key={order.id} className={cn("p-6 shadow-xl", index === 0 ? "border-2 border-blue-500 shadow-blue-100" : "shadow-gray-50")}>
            {index === 0 && (
              <div className="bg-blue-500 text-white text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full inline-block mb-3">
                Mais Próximo
              </div>
            )}
            <div className="flex justify-between items-start mb-4">
              <div>
                <h4 className="font-black text-gray-900">{order.endereco_entrega}</h4>
                <p className="text-xs text-gray-400 font-bold uppercase tracking-widest mt-1">
                  {(order as any).driverDist ? (order as any).driverDist.toFixed(1) : order.distancia_km}km de distância
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-black text-gray-400 uppercase mb-1">Taxa</p>
                <p className="font-black text-orange-600 text-xl">
                  {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(order.taxa_entrega)}
                </p>
              </div>
            </div>
            <div className="flex gap-3">
              <Button onClick={() => openRoute(order)} className="bg-gray-100 text-gray-600 py-3 rounded-xl font-black px-4">
                <MapPin className="w-5 h-5" />
              </Button>
              <Button onClick={() => acceptOrder(order.id)} className="flex-1 bg-gray-900 text-white py-3 rounded-xl font-black">
                Aceitar Entrega
              </Button>
            </div>
          </Card>
        ))}
        {sortedAvailable.length === 0 && (
          <div className="bg-white p-12 rounded-3xl border border-dashed border-gray-200 text-center">
            <p className="text-gray-400 font-bold italic">Nenhum pedido disponível no momento.</p>
          </div>
        )}
      </section>
    </div>
  );
}

function AdminDashboard() {
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [tab, setTab] = useState<'products' | 'orders' | 'reviews'>('orders');
  const [isAdding, setIsAdding] = useState(false);
  const [newProduct, setNewProduct] = useState<Partial<Product>>({
    nome: '',
    descricao: '',
    preco: 0,
    categoria: 'Lanches',
    foto_url: '🍔',
    disponivel: true
  });

  useEffect(() => {
    const unsubProducts = onSnapshot(collection(db, 'products'), (snapshot) => {
      setProducts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Product)));
    });
    const unsubOrders = onSnapshot(query(collection(db, 'orders'), orderBy('criado_em', 'desc')), (snapshot) => {
      setOrders(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Order)));
    });
    const unsubReviews = onSnapshot(query(collection(db, 'avaliacoes'), orderBy('criado_em', 'desc')), (snapshot) => {
      setReviews(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });
    return () => { unsubProducts(); unsubOrders(); unsubReviews(); };
  }, []);

  const totalPedidos = orders.length;
  const faturamento = orders.filter(o => o.status !== 'cancelado').reduce((acc, o) => acc + o.total, 0);
  const tempoMedio = "35 min"; // Mocked for now
  const avaliacaoMedia = reviews.length > 0 ? (reviews.reduce((acc, r) => acc + r.nota, 0) / reviews.length).toFixed(1) : "N/A";

  const handleAddProduct = async () => {
    if (!newProduct.nome || !newProduct.preco) return toast.error('Preencha os campos obrigatórios');
    try {
      await addDoc(collection(db, 'products'), {
        ...newProduct,
        atualizado_em: serverTimestamp()
      });
      setIsAdding(false);
      setNewProduct({ nome: '', descricao: '', preco: 0, categoria: 'Lanches', foto_url: '🍔', disponivel: true });
      toast.success('Produto adicionado!');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'products');
    }
  };

  const updateOrderStatus = async (orderId: string, status: OrderStatus) => {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status,
        atualizado_em: serverTimestamp()
      });
      toast.success(`Pedido atualizado para: ${status}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
    }
  };

  const toggleAvailability = async (product: Product) => {
    try {
      await updateDoc(doc(db, 'products', product.id), {
        disponivel: !product.disponivel,
        atualizado_em: serverTimestamp()
      });
      toast.info(`${product.nome} ${!product.disponivel ? 'ativado' : 'pausado'}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `products/${product.id}`);
    }
  };

  return (
    <div className="space-y-8 pb-12">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="p-4 bg-orange-50 border-orange-100">
          <p className="text-[10px] font-black uppercase text-orange-600 tracking-widest mb-1">Total Pedidos</p>
          <p className="text-2xl font-black text-gray-900">{totalPedidos}</p>
        </Card>
        <Card className="p-4 bg-green-50 border-green-100">
          <p className="text-[10px] font-black uppercase text-green-600 tracking-widest mb-1">Faturamento</p>
          <p className="text-2xl font-black text-gray-900">{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(faturamento)}</p>
        </Card>
        <Card className="p-4 bg-blue-50 border-blue-100">
          <p className="text-[10px] font-black uppercase text-blue-600 tracking-widest mb-1">Tempo Médio</p>
          <p className="text-2xl font-black text-gray-900">{tempoMedio}</p>
        </Card>
        <Card className="p-4 bg-yellow-50 border-yellow-100">
          <p className="text-[10px] font-black uppercase text-yellow-600 tracking-widest mb-1">Avaliação Média</p>
          <div className="flex items-center gap-2">
            <p className="text-2xl font-black text-gray-900">{avaliacaoMedia}</p>
            <Star className="w-5 h-5 text-yellow-500 fill-current" />
          </div>
        </Card>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex gap-6 overflow-x-auto pb-2 scrollbar-hide">
          <button 
            onClick={() => setTab('orders')}
            className={cn("pb-4 font-black transition-all border-b-4 text-lg whitespace-nowrap", tab === 'orders' ? "border-orange-600 text-orange-600" : "border-transparent text-gray-300")}
          >
            Pedidos
          </button>
          <button 
            onClick={() => setTab('products')}
            className={cn("pb-4 font-black transition-all border-b-4 text-lg whitespace-nowrap", tab === 'products' ? "border-orange-600 text-orange-600" : "border-transparent text-gray-300")}
          >
            Estoque
          </button>
          <button 
            onClick={() => setTab('reviews')}
            className={cn("pb-4 font-black transition-all border-b-4 text-lg whitespace-nowrap", tab === 'reviews' ? "border-orange-600 text-orange-600" : "border-transparent text-gray-300")}
          >
            Avaliações
          </button>
        </div>
        {tab === 'products' && (
          <Button 
            onClick={() => setIsAdding(true)}
            className="bg-gray-900 text-white flex items-center gap-2 px-6 py-3 rounded-2xl shadow-lg"
          >
            <PlusCircle className="w-5 h-5" /> <span className="hidden sm:inline">Novo Item</span>
          </Button>
        )}
      </div>

      {tab === 'products' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {products.map(product => (
            <Card key={product.id} className="p-5 flex items-center justify-between group hover:border-orange-200 transition-all">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 bg-gray-50 rounded-2xl flex items-center justify-center text-3xl shadow-inner">
                  {product.foto_url}
                </div>
                <div>
                  <h4 className="font-black text-gray-900">{product.nome}</h4>
                  <p className="text-[10px] font-black uppercase text-gray-400 tracking-widest">{product.categoria}</p>
                  <p className="text-orange-600 font-black text-sm mt-1">
                    {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(product.preco)}
                  </p>
                </div>
              </div>
              <div className="flex flex-col items-end gap-3">
                <button 
                  onClick={() => toggleAvailability(product)}
                  className={cn(
                    "px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest transition-all",
                    product.disponivel ? "bg-green-100 text-green-600" : "bg-red-100 text-red-600"
                  )}
                >
                  {product.disponivel ? 'Ativo' : 'Pausado'}
                </button>
                <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button className="p-2 bg-gray-50 rounded-xl text-gray-400 hover:text-orange-600"><Edit className="w-4 h-4" /></button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      
      {tab === 'orders' && (
        <div className="space-y-6">
          {orders.map(order => (
            <Card key={order.id} className="p-6 border-l-8 border-l-gray-900 shadow-xl shadow-gray-100">
              <div className="flex justify-between items-start mb-6">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs font-black text-gray-300 uppercase tracking-widest">#{order.id.slice(0, 6)}</span>
                    <span className={cn(
                      "text-[10px] font-black uppercase px-2 py-1 rounded-lg tracking-widest",
                      order.status === 'pendente' ? "bg-yellow-100 text-yellow-600" : 
                      order.status === 'entregue' ? "bg-green-100 text-green-600" : "bg-blue-100 text-blue-600"
                    )}>
                      {order.status}
                    </span>
                  </div>
                  <h4 className="font-black text-lg text-gray-900">{order.endereco_entrega}</h4>
                </div>
                <div className="text-right">
                  <p className="font-black text-orange-600 text-xl">
                    {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(order.total)}
                  </p>
                  <p className="text-[10px] font-bold text-gray-400 uppercase mt-1">{order.metodo_pagamento}</p>
                </div>
              </div>

              <div className="bg-gray-50 rounded-2xl p-4 mb-6 space-y-2">
                {order.items.map((item, idx) => (
                  <div key={idx} className="flex justify-between text-sm">
                    <span className="font-bold text-gray-700">{item.quantidade}x {item.nome}</span>
                    {item.observacao && <span className="text-xs italic text-gray-400">({item.observacao})</span>}
                  </div>
                ))}
              </div>

              <div className="flex gap-3">
                {order.status === 'pendente' && (
                  <Button onClick={() => updateOrderStatus(order.id, 'em_preparo')} className="flex-1 bg-gray-900 text-white py-4 rounded-2xl font-black">
                    Aceitar Pedido
                  </Button>
                )}
                {order.status === 'em_preparo' && (
                  <Button onClick={() => updateOrderStatus(order.id, 'saiu_entrega')} className="flex-1 bg-orange-600 text-white py-4 rounded-2xl font-black flex items-center justify-center gap-2">
                    <Truck className="w-5 h-5" /> Chamar Entregador
                  </Button>
                )}
              </div>
            </Card>
          ))}
          {orders.length === 0 && (
            <div className="bg-white p-20 rounded-3xl border border-dashed border-gray-200 text-center">
              <p className="text-gray-400 font-bold">Nenhum pedido registrado.</p>
            </div>
          )}
        </div>
      )}

      {tab === 'reviews' && (
        <div className="space-y-4">
          {reviews.map(review => (
            <Card key={review.id} className="p-6">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <div className="flex items-center gap-1 mb-2">
                    {[1, 2, 3, 4, 5].map(star => (
                      <Star key={star} className={cn("w-4 h-4", review.nota >= star ? "text-yellow-400 fill-current" : "text-gray-200")} />
                    ))}
                  </div>
                  <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">Pedido #{review.id_pedido.slice(0, 6)}</p>
                </div>
                <p className="text-[10px] font-bold text-gray-400 uppercase">
                  {review.criado_em instanceof Timestamp ? review.criado_em.toDate().toLocaleDateString('pt-BR') : 'Hoje'}
                </p>
              </div>
              {review.comentario && (
                <div className="bg-gray-50 rounded-2xl p-4">
                  <p className="text-sm text-gray-600 italic">"{review.comentario}"</p>
                </div>
              )}
            </Card>
          ))}
          {reviews.length === 0 && (
            <div className="bg-white p-20 rounded-3xl border border-dashed border-gray-200 text-center">
              <p className="text-gray-400 font-bold">Nenhuma avaliação registrada.</p>
            </div>
          )}
        </div>
      )}

      {/* Add Product Modal */}
      <AnimatePresence>
        {isAdding && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="bg-white w-full max-w-md rounded-3xl p-8 shadow-2xl"
            >
              <div className="flex justify-between items-center mb-8">
                <h3 className="text-2xl font-black text-gray-900">Novo Produto</h3>
                <button onClick={() => setIsAdding(false)} className="p-2 hover:bg-gray-100 rounded-full transition-colors">
                  <X className="w-6 h-6 text-gray-400" />
                </button>
              </div>
              
              <div className="space-y-5">
                <div className="space-y-2">
                  <label className="text-xs font-black uppercase text-gray-400 tracking-widest">Nome do Produto</label>
                  <input 
                    type="text" 
                    value={newProduct.nome}
                    onChange={e => setNewProduct({...newProduct, nome: e.target.value})}
                    className="w-full p-4 bg-gray-50 rounded-2xl border border-transparent focus:bg-white focus:border-orange-500 outline-none transition-all"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-black uppercase text-gray-400 tracking-widest">Preço (R$)</label>
                    <input 
                      type="number" 
                      value={newProduct.preco}
                      onChange={e => setNewProduct({...newProduct, preco: parseFloat(e.target.value)})}
                      className="w-full p-4 bg-gray-50 rounded-2xl border border-transparent focus:bg-white focus:border-orange-500 outline-none transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-black uppercase text-gray-400 tracking-widest">Categoria</label>
                    <select 
                      value={newProduct.categoria}
                      onChange={e => setNewProduct({...newProduct, categoria: e.target.value})}
                      className="w-full p-4 bg-gray-50 rounded-2xl border border-transparent focus:bg-white focus:border-orange-500 outline-none transition-all appearance-none"
                    >
                      <option>Lanches</option>
                      <option>Bebidas</option>
                      <option>Sobremesas</option>
                      <option>Pizzas</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-black uppercase text-gray-400 tracking-widest">Descrição</label>
                  <textarea 
                    value={newProduct.descricao}
                    onChange={e => setNewProduct({...newProduct, descricao: e.target.value})}
                    className="w-full p-4 bg-gray-50 rounded-2xl border border-transparent focus:bg-white focus:border-orange-500 outline-none transition-all h-24 resize-none"
                  />
                </div>
                <Button 
                  onClick={handleAddProduct}
                  className="w-full bg-orange-600 text-white py-5 rounded-2xl font-black text-lg shadow-xl shadow-orange-100 mt-4"
                >
                  Salvar Produto
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function AddressesView({ selectedId, onSelect }: { selectedId: string | null; onSelect: (id: string) => void }) {
  const { user } = useAuth();
  const [addresses, setAddresses] = useState<Endereco[]>([]);
  const [loading, setLoading] = useState(true);
  const [newAddr, setNewAddr] = useState<Partial<Endereco>>({
    cep: '',
    logradouro: '',
    numero: '',
    bairro: '',
    referencia: '',
    coordenadas: { lat: -23.5489, lng: -46.6388 },
    principal: false
  });
  const [isSearchingCep, setIsSearchingCep] = useState(false);

  const { isLoaded } = useLoadScript({
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '',
  });

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'addresses'), where('id_usuario', '==', user.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Endereco));
      setAddresses(list);
      setLoading(false);
      
      // If user already has an address, we can populate the form with the first one to allow editing
      if (list.length > 0) {
        const addr = list[0];
        setNewAddr({
          cep: addr.cep || '',
          logradouro: addr.logradouro,
          numero: addr.numero,
          bairro: addr.bairro,
          referencia: addr.referencia || '',
          coordenadas: addr.coordenadas,
          principal: addr.principal
        });
      }
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'addresses'));
    return unsubscribe;
  }, [user]);

  const buscarCEP = async () => {
    if (!newAddr.cep) return;
    const cepLimpo = newAddr.cep.replace(/\D/g, '');
    if (cepLimpo.length !== 8) {
      toast.error('CEP inválido');
      return;
    }
    
    setIsSearchingCep(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`);
      const data = await res.json();
      
      if (data.erro) {
        toast.error('CEP não encontrado');
        setIsSearchingCep(false);
        return;
      }

      let lat = -23.5489;
      let lng = -46.6388;

      try {
        const geoRes = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(data.logradouro)},${encodeURIComponent(data.localidade)},${data.uf},Brazil`);
        const geoData = await geoRes.json();
        if (geoData && geoData.length > 0) {
          lat = parseFloat(geoData[0].lat);
          lng = parseFloat(geoData[0].lon);
        }
      } catch (e) {
        console.error("Geocoding error", e);
      }

      setNewAddr(prev => ({
        ...prev,
        logradouro: data.logradouro,
        bairro: data.bairro,
        coordenadas: { lat, lng }
      }));
      toast.success('Endereço encontrado com sucesso!');
    } catch (error) {
      toast.error('Erro ao buscar CEP');
    } finally {
      setIsSearchingCep(false);
    }
  };

  const handleAdd = async () => {
    if (!user || !newAddr.logradouro || !newAddr.numero || !newAddr.bairro || !newAddr.cep) return toast.error('Preencha os campos obrigatórios');
    try {
      if (addresses.length > 0) {
        // Update existing address
        await updateDoc(doc(db, 'addresses', addresses[0].id), {
          ...newAddr,
          id_usuario: user.uid,
          principal: true
        });
        toast.success('Endereço atualizado!');
        onSelect(addresses[0].id);
      } else {
        // Create new address
        const docRef = await addDoc(collection(db, 'addresses'), {
          ...newAddr,
          id_usuario: user.uid,
          principal: true
        });
        toast.success('Endereço salvo!');
        onSelect(docRef.id);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'addresses');
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6 pb-12"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-black text-gray-900">Meu Endereço</h2>
      </div>

      <Card className="p-6 space-y-4 border-2 border-orange-100 bg-orange-50/30">
        <div className="grid grid-cols-1 gap-3">
          <div className="flex gap-2">
            <input 
              placeholder="CEP *" 
              value={newAddr.cep || ''} 
              onChange={e => setNewAddr({...newAddr, cep: e.target.value})}
              className="flex-1 bg-white border border-gray-100 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-orange-100"
              maxLength={9}
            />
            <Button 
              onClick={buscarCEP} 
              disabled={isSearchingCep}
              className="bg-gray-900 text-white px-6 rounded-xl font-bold"
            >
              {isSearchingCep ? 'Buscando...' : 'Buscar'}
            </Button>
          </div>
          <input 
            placeholder="Logradouro *" 
            value={newAddr.logradouro} 
            onChange={e => setNewAddr({...newAddr, logradouro: e.target.value})}
            className="w-full bg-white border border-gray-100 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-orange-100"
          />
          <div className="grid grid-cols-2 gap-3">
            <input 
              placeholder="Número *" 
              value={newAddr.numero} 
              onChange={e => setNewAddr({...newAddr, numero: e.target.value})}
              className="w-full bg-white border border-gray-100 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-orange-100"
            />
            <input 
              placeholder="Bairro *" 
              value={newAddr.bairro} 
              onChange={e => setNewAddr({...newAddr, bairro: e.target.value})}
              className="w-full bg-white border border-gray-100 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-orange-100"
            />
          </div>
          <input 
            placeholder="Referência (opcional)" 
            value={newAddr.referencia} 
            onChange={e => setNewAddr({...newAddr, referencia: e.target.value})}
            className="w-full bg-white border border-gray-100 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-orange-100"
          />
        </div>

        {isLoaded && newAddr.coordenadas && (
          <div className="h-48 rounded-xl overflow-hidden border-2 border-orange-200 mt-4">
            <GoogleMap
              mapContainerStyle={{ width: '100%', height: '100%' }}
              center={newAddr.coordenadas}
              zoom={15}
              options={{
                disableDefaultUI: true,
                zoomControl: true,
              }}
            >
              <Marker position={newAddr.coordenadas} />
            </GoogleMap>
          </div>
        )}

        <Button onClick={handleAdd} className="w-full bg-orange-600 text-white py-4 font-black shadow-lg shadow-orange-100 mt-4">
          Salvar e Continuar
        </Button>
      </Card>
    </motion.div>
  );
}
