import { request } from '../utils/request';
import React, { useEffect, useState } from 'react';
import './anton.css';
import './storefront.css';
import { motion, AnimatePresence } from 'framer-motion';
import { initialProducts } from '../data/products';
import { ArrowLeft, ArrowRight, ArrowDownRight, Pause, Play, ArrowUpRight, ArrowUpDown, Search, ShoppingBag, Menu, X, ShoppingCart, Plus, Minus, Trash2, Check, Truck, Sparkles, Heart, ImageOff } from 'lucide-react';
import { effectivePrice, formatPrice } from '../utils/pricing';
import type { Product } from '../types';

function storedList<T>(key: string): T[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}
function localStorageSafe(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage disabled */ }
}
const STORAGE_KEY = 'gemtide-public-catalog-v2';

const loadProducts = (): Product[] => {
  if (typeof window === 'undefined') return initialProducts;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return initialProducts;
    const parsed = JSON.parse(stored) as Product[];
    if (!Array.isArray(parsed)) return initialProducts;
    return parsed.filter(p => p.active);
  } catch {
    return initialProducts;
  }
};

interface CartItem {
  product: Product;
  quantity: number;
}

function Photo({product,eager=false}:{product:Product;eager?:boolean}) {
  const [failed,setFailed]=useState('');
  return !product.image||failed===product.image
    ? <span className="gt-missing"><ImageOff/>Photo unavailable</span>
    : <img src={product.image} alt={product.name} loading={eager?'eager':'lazy'} onError={()=>setFailed(product.image)}/>;
}

const LandingPage: React.FC = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState('All');
  const [products, setProducts] = useState<Product[]>(() => loadProducts());
  const [cart, setCart] = useState<CartItem[]>(() => storedList<CartItem>('gemtide-cart').filter(i => i?.product && i.quantity > 0));
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [checkoutForm, setCheckoutForm] = useState({
    name: '',
    phone: '',
    address: '',
    paymentMethod: 'phonepe' as 'phonepe' | 'gpay' | 'paytm' | 'other'
  });
  const [orderSuccess, setOrderSuccess] = useState(false);
  const [favorites, setFavorites] = useState<number[]>(() => storedList<number>('gemtide-favorites'));

  const categories = ['All', 'Rings', 'Chains', 'Watches', 'Apparel', 'Bags', 'T-Shirts', 'Artifacts'];

  const [catalogError, setCatalogError] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [orderError, setOrderError] = useState('');
  const attempt = React.useRef({ fingerprint: '', id: '' });
  const revision = React.useRef('');
  const loading = React.useRef(false);
  const queued = React.useRef(false);
  const refreshProducts = React.useCallback(async () => {
    if (loading.current) {
      queued.current = true;
      return;
    }
    loading.current = true;
    try {
      do {
        queued.current = false;
        const url = '/api/products?sync=1&since=' + encodeURIComponent(revision.current);
        const data = await request<{ revision: string; products?: Product[] }>(url);
        if (!data.revision) throw new Error('Missing catalog revision');
        if (data.revision !== revision.current) {
          if (!Array.isArray(data.products)) throw new Error('Invalid catalog');
          const list = data.products.filter(p => p.active !== false);
          setProducts(list);
          setCart(items => items.map(item => {
            const latest = list.find(p => p.id === item.product.id);
            return { ...item, product: latest || { ...item.product, stock: 0, active: false } };
          }));
          revision.current = data.revision;
          localStorageSafe(STORAGE_KEY, list);
        }
        setCatalogError(false);
      } while (queued.current);
    } catch { setCatalogError(true); }
    finally { loading.current = false; }
  }, []);

  useEffect(() => {
    refreshProducts();
    const check = () => { if (!document.hidden) void refreshProducts(); };
    const onPublish = (event: StorageEvent) => {
      if (event.key === 'gemtide-published') void refreshProducts();
    };
    const pollInterval = setInterval(check, 5000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', refreshProducts);
    window.addEventListener('storage', onPublish);

    return () => {
      clearInterval(pollInterval);
      document.removeEventListener('visibilitychange', check);

      window.removeEventListener('focus', refreshProducts);
      window.removeEventListener('storage', onPublish);
    };
  }, [refreshProducts]);

  useEffect(() => {
    localStorageSafe('gemtide-cart', cart);
  }, [cart]);

  useEffect(() => {
    localStorageSafe('gemtide-favorites', favorites);
  }, [favorites]);

  const toggleFavorite = (id: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const isLiked = favorites.includes(id);
    setFavorites(prev => 
      prev.includes(id) ? prev.filter(favId => favId !== id) : [...prev, id]
    );
    request<{ likes: number }>('/api/products/like', { productId: id, liked: !isLiked })
      .then(data => setProducts(prev => prev.map(p => p.id === id ? { ...p, likes: data.likes } : p)))
      .catch(() => console.warn('Favorite retained on this device only.'));
  };

  const [query,setQuery]=useState('');
  const [sort,setSort]=useState('');
  const [saved,setSaved]=useState(false);
  const [paused,setPaused]=useState(false);
  const [slide,setSlide]=useState(0);
  const [detail,setDetail]=useState<number|null>(null);
  const searchRef=React.useRef<HTMLInputElement>(null);
  const dialogRef=React.useRef<HTMLDialogElement>(null);
  const selected=products.find(p=>p.id===detail);
  const features=products.filter(p=>p.image&&p.stock>0).sort((a,b)=>Number(b.image.startsWith('data:'))-Number(a.image.startsWith('data:'))).slice(0,4);
  const feature=features[slide%features.length];
  const savedCount=products.filter(p=>favorites.includes(p.id)).length;
  const browse=(onlySaved=false)=>{
    setSaved(onlySaved);setQuery('');setActiveCategory('All');setIsMenuOpen(false);
    document.getElementById('collections')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  };
  useEffect(()=>{
    if(selected)dialogRef.current?.showModal();
    else setDetail(null);
  },[selected]);
  useEffect(()=>{
    const close=(e:KeyboardEvent)=>{
      if(e.key!=='Escape'||placing||selected)return;
      if(isCheckoutOpen)setIsCheckoutOpen(false);
      else if(isCartOpen)setIsCartOpen(false);
      else setIsMenuOpen(false);
    };
    if(selected||isCartOpen||isCheckoutOpen)document.body.style.overflow='hidden';
    window.addEventListener('keydown',close);
    return ()=>{window.removeEventListener('keydown',close);document.body.style.overflow=''};
  },[selected,isCartOpen,isCheckoutOpen,placing]);
  const amount=(p:Product)=>effectivePrice(p.price,p.offer);
  const price=(p:Product)=><span className="gt-price">{formatPrice(amount(p))}{p.offer>0&&<del>{formatPrice(p.price)}</del>}</span>;
  const heart=(p:Product)=><button className="gt-heart" aria-label={'Save '+p.name} aria-pressed={favorites.includes(p.id)} onClick={e=>toggleFavorite(p.id,e)}><Heart size={18} fill={favorites.includes(p.id)?'currentColor':'none'}/></button>;
  const filteredProducts=products.filter(p=>
    (!saved||favorites.includes(p.id)) &&
    (activeCategory==='All'||(p.category||'Rings').trim().toLowerCase()===activeCategory.toLowerCase()) &&
    [p.name,p.tag,p.category].join(' ').toLowerCase().includes(query.trim().toLowerCase())
  ).sort((a,b)=>sort==='asc'?amount(a)-amount(b):sort==='desc'?amount(b)-amount(a):sort==='sale'?b.offer-a.offer:0);

  const addToCart = (product: Product, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stock) {
          alert(`Only ${product.stock} units are in stock.`);
          return prev;
        }
        return prev.map(item => 
          item.product.id === product.id 
            ? { ...item, quantity: item.quantity + 1 } 
            : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    setIsCartOpen(true);
  };

  const updateQuantity = (productId: number, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.product.id === productId) {
        const nextQty = item.quantity + delta;
        if (nextQty <= 0) return null;
        if (delta > 0 && nextQty > item.product.stock) {
          alert(`Only ${item.product.stock} units are in stock.`);
          return item;
        }
        return { ...item, quantity: nextQty };
      }
      return item;
    }).filter((item): item is CartItem => item !== null));
  };

  const removeFromCart = (productId: number) => {
    setCart(prev => prev.filter(item => item.product.id !== productId));
  };

  const inventoryIssue = cart.some(item => item.product.stock < item.quantity);
  useEffect(() => {
    if (inventoryIssue && !placing) setIsCheckoutOpen(false);
  }, [inventoryIssue,placing]);

  const cartTotal = cart.reduce((sum, item) => 
    sum + effectivePrice(item.product.price, item.product.offer) * item.quantity, 0
  );

  const gstAmount = cartTotal * 0.18;
  const deliveryFee = cartTotal > 0 && cartTotal < 699 ? 100 : 0;
  const grandTotal = cartTotal + gstAmount + deliveryFee;

  const cartItemsCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (placing || inventoryIssue || !cart.length) return;
    if (!checkoutForm.name || !checkoutForm.phone || !checkoutForm.address) {
      alert('Please fill in all details.');
      return;
    }

    const phoneNumber = '917083103399';
    const orderLines = cart.map(item => {
      const finalPrice = effectivePrice(item.product.price, item.product.offer);
      return `• ${item.product.name} (x${item.quantity}) - ${formatPrice(finalPrice * item.quantity)}`;
    }).join('\n');

    let paymentMethodText = 'UPI Payment';
    if (checkoutForm.paymentMethod === 'phonepe') paymentMethodText = 'PhonePe (UPI)';
    else if (checkoutForm.paymentMethod === 'gpay') paymentMethodText = 'Google Pay (UPI)';
    else if (checkoutForm.paymentMethod === 'paytm') paymentMethodText = 'Paytm (UPI)';
    else if (checkoutForm.paymentMethod === 'other') paymentMethodText = 'Other UPI App';

    const message = `*GemTide Jewelry - New Order* ✦
----------------------------------
*Customer Details:*
• Name: ${checkoutForm.name}
• Phone: ${checkoutForm.phone}
• Shipping Address: ${checkoutForm.address}
• Payment Method: ${paymentMethodText}

*Order Details:*
${orderLines}

----------------------------------
*Subtotal:* ${formatPrice(cartTotal)}
*GST (18%):* ${formatPrice(gstAmount)}
*Delivery Fee:* ${deliveryFee === 0 ? 'FREE' : formatPrice(deliveryFee)}
*Grand Total:* ${formatPrice(grandTotal)}
----------------------------------
Thank you for shopping with GemTide!`;

    const orderData = {
      id: '',
      date: new Date().toISOString(),
      customerName: checkoutForm.name,
      customerPhone: checkoutForm.phone,
      customerAddress: checkoutForm.address,
      paymentMethod: paymentMethodText,
      items: cart.map(item => ({
        productId: item.product.id, name: item.product.name,
        quantity: item.quantity,
        price: effectivePrice(item.product.price, item.product.offer)
      })),
      grandTotal: grandTotal
    };

    const fingerprint = JSON.stringify([checkoutForm, orderData.items]);
    if (attempt.current.fingerprint !== fingerprint) {
      attempt.current = { fingerprint, id: 'ORD-' + crypto.randomUUID() };
    }
    orderData.id = attempt.current.id;
    setPlacing(true);
    setOrderError('');
    try {
      await request('/api/orders', orderData);
    } catch (error) {
      setOrderError((error as Error).message + ' Your cart is still here.');
      refreshProducts();
      return;
    } finally { setPlacing(false); }
    attempt.current.fingerprint = '';
    localStorageSafe('gemtide-cart', []);
    const encodedMessage = encodeURIComponent(message);
    const whatsappUrl = `https://wa.me/${phoneNumber}?text=${encodedMessage}`;

    setCart([]);
    setCheckoutForm({ name: '', phone: '', address: '', paymentMethod: 'phonepe' });
    setIsCheckoutOpen(false);
    setIsCartOpen(false);
    setOrderSuccess(true);
    window.location.assign(whatsappUrl);
  };

  return (
    <div className="gt" id="top">
      <div className="gt-strip"><Truck size={15}/> Free delivery on orders of ₹699 and above</div>
      <header className="gt-nav">
        <nav aria-label="Shop">
          <button className="gt-mobile" aria-label="Toggle menu" aria-expanded={isMenuOpen} onClick={()=>setIsMenuOpen(!isMenuOpen)}>{isMenuOpen?<X/>:<Menu/>}</button>
          <button className="gt-desktop uppercase" onClick={()=>browse()}>Shop all</button>
          <a className="gt-desktop" href="#about">Our story</a>
          <a className="gt-desktop" href="#contact">Contact</a>
        </nav>
        <a href="#top" className="gt-logo" onClick={()=>setIsMenuOpen(false)}>GEMTIDE</a>
        <nav aria-label="Shopping tools">
          <button aria-label="Search" onClick={()=>{browse();searchRef.current?.focus({preventScroll:true})}}><Search/></button>
          <button aria-label="Saved items" aria-pressed={saved} onClick={()=>browse(!saved)}><Heart fill={saved?'currentColor':'none'}/>{savedCount>0&&<small>{savedCount}</small>}</button>
          <button aria-label="Open cart" onClick={()=>{setIsMenuOpen(false);setIsCartOpen(true)}}><ShoppingBag/>{cartItemsCount>0&&<small>{cartItemsCount}</small>}</button>
        </nav>
        {isMenuOpen&&<div className="gt-links"><button onClick={()=>browse()}>Shop all</button><a href="#about" onClick={()=>setIsMenuOpen(false)}>Our story</a><a href="#contact" onClick={()=>setIsMenuOpen(false)}>Contact</a></div>}
      </header>
      <main>
        {feature && <section className="gt-hero" aria-label="Featured pieces">
          <div className="gt-scene" key={feature.id}><Photo product={feature} eager/></div>
          <div className="gt-intro">
            <div className="gt-label">✳ &nbsp; GEMTIDE &nbsp; / &nbsp; THE STREET EDIT</div>
            <h1>Stack it <svg aria-hidden="true" viewBox="0 0 100 86"><path d="M37 6 Q40 45 75 48 Q40 51 37 86 Q33 51 0 48 Q34 45 37 6 M80 0 Q81 20 100 21 Q81 23 80 43 Q78 23 60 21 Q78 20 80 0"/></svg><br/>your way.</h1>
            <p>Rings, chains and streetwear. Mix what you like.</p>
            <button className="gt-cta" onClick={()=>browse()}>Shop the drop <ArrowDownRight size={21}/></button>
          </div>
          <svg className="gt-sticker" viewBox="0 0 120 120" aria-hidden="true">
            <polygon points={Array.from({length:32},(_,i)=>{
              const a=i*Math.PI/16, r=i%2?48:58;
              return [60+r*Math.cos(a),60+r*Math.sin(a)].join(',');
            }).join(' ')}/>
            <g fill="currentColor"><ellipse cx="48" cy="48" rx="4.5" ry="11"/><ellipse cx="72" cy="48" rx="4.5" ry="11"/></g>
            <path d="M34 65 Q59 106 86 65 M30 68 L38 62 M82 62 L90 68" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round"/>
          </svg>
          {features.length>1&&<div className="gt-controls">
            <button aria-label="Previous feature" onClick={()=>setSlide((slide+features.length-1)%features.length)}><ArrowLeft/></button>
            <span>{String(slide%features.length+1).padStart(2,'0')} / {String(features.length).padStart(2,'0')}</span>
            <button aria-label="Next feature" onClick={()=>setSlide((slide+1)%features.length)}><ArrowRight/></button>
          </div>}
          <button className="gt-caption" onClick={()=>setDetail(feature.id)}><span>{feature.name}<small>{price(feature)}</small></span><ArrowUpRight/></button>
        </section>}
        <div className="gt-tape" data-paused={paused}>
          <button aria-label={paused?'Play category strip':'Pause category strip'} onClick={()=>setPaused(!paused)}>{paused?<Play size={15}/>:<Pause size={15}/>}</button>
          {[0,1].map(i=><div aria-hidden="true" key={i}>{categories.slice(1).map(c=><span key={c}>{c}<b>✳</b></span>)}</div>)}
        </div>
        <section id="collections" className="gt-catalog">
          <div className="gt-tools">
            <h2>{saved?'Your saves':'Shop the lineup'}</h2>
            <div className="gt-search"><Search size={17}/><input ref={searchRef} type="search" aria-label="Search products" placeholder="Search pieces" value={query} onChange={e=>setQuery(e.target.value)}/></div>
            <label className="gt-sort"><ArrowUpDown size={16}/><select aria-label="Sort products" value={sort} onChange={e=>setSort(e.target.value)}>
              <option value="">Featured</option><option value="asc">Price ↑</option><option value="desc">Price ↓</option><option value="sale">Discount</option>
            </select></label>
          </div>
          <div className="gt-tabs">
            {saved&&<button onClick={()=>browse()}>Exit saved <X size={13}/></button>}
            {categories.map(c=><button key={c} aria-pressed={activeCategory===c} onClick={()=>setActiveCategory(c)}>{c}</button>)}
            <span aria-live="polite">{filteredProducts.length} {filteredProducts.length===1?'piece':'pieces'}</span>
          </div>
          {catalogError&&<p role="alert">Showing the last available catalog. <button className="underline" onClick={refreshProducts}>Retry</button></p>}
          {!filteredProducts.length&&<div className="gt-empty"><h3>{saved&&!savedCount?'No saved pieces yet':'No matching pieces'}</h3>
            <p>{saved&&!savedCount?'Tap a heart to keep a piece here.':'Try a different category or search.'}</p>
            <button className="gt-cta" onClick={()=>browse()}>Browse all pieces</button></div>}
          <div className="gt-grid">
            {filteredProducts.map(p=><article key={p.id}>
              <div className="gt-frame">
                <button className="gt-photo" aria-label={'View '+p.name} onClick={()=>setDetail(p.id)}><Photo product={p}/></button>
                {heart(p)}
                {(p.stock<1||p.offer>0)&&<span className="gt-badge">{p.stock<1?'Sold out':p.offer+'% off'}</span>}
              </div>
              <button className="gt-name" onClick={()=>setDetail(p.id)}>{p.name}</button>
              <p>{p.tag}</p>
              <div className="gt-buy">{price(p)}<button disabled={p.stock<1} onClick={()=>addToCart(p)}><Plus size={15}/> {p.stock?'Add to Cart':'Sold out'}</button></div>
            </article>)}
          </div>
        </section>
        <section className="gt-about" id="about"><div><div className="gt-label">Our story · Pune, India</div><h2>From Pune <i>with love.</i></h2></div>
        <p>GemTide brings together sculptural jewellery and streetwear. We like the contrast of a bold signet with a soft tee, or a polished chain against a worn collar. Start with the pieces you already love and build from there.</p></section>
      </main>
      <footer id="contact"><a className="gt-logo" href="#top">GEMTIDE</a><a href="mailto:gemtidecollection@gmail.com">gemtidecollection@gmail.com</a><a href="https://wa.me/917083103399" target="_blank" rel="noreferrer">WhatsApp support ↗</a><a href="#top">Back to top ↑</a></footer>
      {selected&&<dialog ref={dialogRef} aria-labelledby="piece-title" className="gt-detail" onCancel={()=>setDetail(null)} onClick={e=>{if(e.target===e.currentTarget)setDetail(null)}}>
        <div><div className="gt-frame"><Photo product={selected} eager/>{heart(selected)}</div>
        <section><button aria-label="Close details" className="gt-close" onClick={()=>setDetail(null)}><X/></button>
        <div className="gt-label">{selected.category}</div>
        <h2 id="piece-title">{selected.name}</h2>{price(selected)}<p>{selected.tag}</p>
        <p>{selected.stock<1?'Sold out':selected.stock<5?'Only '+selected.stock+' left':'In stock'}</p>
        <button className="gt-cta" disabled={!selected.stock} onClick={()=>{setDetail(null);addToCart(selected)}}>Add to Cart <ShoppingBag size={18}/></button>
        <a href={'https://wa.me/917083103399?text='+encodeURIComponent('Hi GemTide, I have a question about '+selected.name)} target="_blank" rel="noreferrer">Ask about this piece ↗</a></section></div>
      </dialog>}
      {/* SHOPPING CART DRAWER */}
      <AnimatePresence>
        {isCartOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsCartOpen(false)}
              className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs"
            />

            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 240 }}
              className="fixed right-0 top-0 bottom-0 z-50 w-full sm:max-w-[420px] bg-white border-l border-slate-200 flex flex-col shadow-xl"
            >
              {/* Header */}
              <div className="p-4 sm:p-6 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <ShoppingCart size={15} className="text-brand-green" />
                  <span className="text-[10px] font-tech font-bold uppercase tracking-[0.25em] text-slate-800">Your Cart ({cartItemsCount})</span>
                </div>
                <button 
                  aria-label="Close cart" onClick={() => setIsCartOpen(false)}
                  className="text-slate-400 hover:text-slate-800 transition-colors p-2"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Items List */}
              <div className="flex-grow overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-6">
                {cart.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center space-y-4">
                    <div className="w-12 h-12 rounded-full border border-slate-200 flex items-center justify-center text-slate-400">
                      <ShoppingCart size={18} />
                    </div>
                    <div>
                      <p className="text-[9px] font-tech uppercase tracking-[0.2em] text-slate-400">Your cart is empty.</p>
                      <button 
                        onClick={() => {setIsCartOpen(false);browse()}}
                        className="mt-4 text-[9px] font-tech font-bold text-brand-green uppercase tracking-[0.2em] underline hover:text-brand-green-dark"
                      >
                        Start Shopping
                      </button>
                    </div>
                  </div>
                ) : (
                  cart.map(item => {
                    const finalPrice = effectivePrice(item.product.price, item.product.offer);
                    return (
                      <div key={item.product.id} className="flex gap-3 sm:gap-4 pb-4 sm:pb-6 border-b border-slate-100 group">
                        {/* Image */}
                        <div className="w-16 h-20 bg-slate-50 rounded-xl overflow-hidden flex-shrink-0 border border-slate-100">
                          <img src={item.product.image} alt={item.product.name} className="w-full h-full object-cover" />
                        </div>
                        {/* Details */}
                        <div className="flex-grow flex flex-col justify-between">
                          <div>
                            <div className="flex justify-between items-start">
                              <h4 className="text-[11px] font-bold text-slate-800 uppercase tracking-wider group-hover:text-brand-green transition-colors">{item.product.name}</h4>
                              <button 
                                aria-label={"Remove "+item.product.name} onClick={() => removeFromCart(item.product.id)}
                                className="text-slate-400 hover:text-red-500 p-1"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                            <span className="text-[9px] text-slate-400 block mt-1">{item.product.tag}</span>
                            {item.product.stock < item.quantity && <p role="alert" className="text-red-700 text-sm mt-2">{item.product.stock ? 'Only '+item.product.stock+' available. Reduce the quantity.' : 'Unavailable. Remove this piece to continue.'}</p>}
                          </div>

                          <div className="flex justify-between items-center mt-3">
                            {/* Quantity Selector */}
                            <div className="flex items-center border border-slate-200 rounded-full px-1 bg-slate-50">
                              <button 
                                aria-label="Decrease quantity" onClick={() => updateQuantity(item.product.id, -1)}
                                className="p-1.5 text-slate-400 hover:text-slate-800"
                              >
                                <Minus size={10} />
                              </button>
                              <span className="px-2 text-[10px] font-bold text-slate-800">{item.quantity}</span>
                              <button 
                                aria-label="Increase quantity" disabled={item.quantity >= item.product.stock} onClick={() => updateQuantity(item.product.id, 1)}
                                className="p-1.5 text-slate-400 hover:text-slate-800"
                              >
                                <Plus size={10} />
                              </button>
                            </div>
                            
                            {/* Price */}
                            <span className="text-[11px] font-bold text-slate-800">
                              {formatPrice(finalPrice * item.quantity)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Footer Checkout */}
              {cart.length > 0 && (
                <div className="p-4 sm:p-6 border-t border-slate-100 bg-slate-50 space-y-4 sm:space-y-5">
                  <div className="space-y-2 text-[10px] font-tech uppercase tracking-widest border-b border-slate-200 pb-3">
                    <div className="flex justify-between items-center text-slate-500">
                      <span>Subtotal</span>
                      <span className="font-bold">{formatPrice(cartTotal)}</span>
                    </div>
                    <div className="flex justify-between items-center text-slate-500">
                      <span>GST (18%)</span>
                      <span className="font-bold">{formatPrice(gstAmount)}</span>
                    </div>
                    <div className="flex justify-between items-center text-slate-500">
                      <span>Delivery Fee</span>
                      <span className="font-bold">{deliveryFee === 0 ? 'FREE' : formatPrice(deliveryFee)}</span>
                    </div>
                  </div>
                  <div className="flex justify-between items-center text-[10px] font-tech font-bold uppercase tracking-widest pt-1">
                    <span className="text-slate-800">Total</span>
                    <span className="text-brand-green text-sm">{formatPrice(grandTotal)}</span>
                  </div>
                  
                  {cartTotal < 699 ? (
                    <div className="bg-amber-500/5 border border-amber-500/10 rounded-2xl p-3 text-[9px] text-amber-600 uppercase tracking-wider flex items-center gap-2.5">
                      <Truck size={12} />
                      <span>Add <strong>{formatPrice(699 - cartTotal)}</strong> more for <strong>Free Delivery</strong></span>
                    </div>
                  ) : (
                    <div className="bg-brand-green/5 border border-brand-green/10 rounded-2xl p-3 text-[9px] text-brand-green uppercase tracking-wider flex items-center gap-2.5">
                      <Truck size={12} />
                      <span>You have earned <strong>Free Delivery</strong></span>
                    </div>
                  )}

                  <button
                    disabled={inventoryIssue} onClick={() => {setOrderError('');setIsCheckoutOpen(true)}}
                    className="w-full bg-brand-green hover:bg-brand-green-dark text-white rounded-full py-3.5 sm:py-4 text-center text-[10px] font-bold uppercase tracking-[0.25em] transition-all shadow-md"
                  >
                    Proceed to Checkout
                  </button>
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* CHECKOUT MODAL */}
      <AnimatePresence>
        {isCheckoutOpen && (
          <div className="fixed inset-0 z-[55] flex items-center justify-center p-3 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsCheckoutOpen(false)}
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              className="relative w-full max-w-[480px] max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-3xl p-5 sm:p-8 shadow-xl z-[55] text-left"
            >
              <button 
                aria-label="Close checkout" onClick={() => setIsCheckoutOpen(false)}
                className="absolute top-4 right-4 text-slate-400 hover:text-slate-800 p-1"
              >
                <X size={18} />
              </button>

              <div className="mb-6 sm:mb-8 flex items-center gap-2">
                <Sparkles className="text-brand-green" size={15} />
                <h3 className="font-serif text-xl sm:text-2xl font-bold text-slate-800 uppercase tracking-widest">Order Details</h3>
              </div>

              <form onSubmit={handleCheckoutSubmit} className="space-y-4 sm:space-y-5 text-[10px] font-tech tracking-wider uppercase font-bold text-slate-500">
                <div>
                  <label className="block mb-2 text-slate-700">Full Name</label>
                  <input
                    type="text"
                    required
                    placeholder="Enter your name"
                    value={checkoutForm.name}
                    onChange={(e) => setCheckoutForm(prev => ({ ...prev, name: e.target.value }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-full px-5 py-3 sm:py-3.5 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-brand-green transition-colors text-base sm:text-xs font-normal tracking-wide normal-case"
                  />
                </div>

                <div>
                  <label className="block mb-2 text-slate-700">WhatsApp Contact Number</label>
                  <input
                    type="tel"
                    required
                    placeholder="e.g. +91 99887 76655"
                    value={checkoutForm.phone}
                    onChange={(e) => setCheckoutForm(prev => ({ ...prev, phone: e.target.value }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-full px-5 py-3 sm:py-3.5 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-brand-green transition-colors text-base sm:text-xs font-normal tracking-wide normal-case"
                  />
                </div>

                <div>
                  <label className="block mb-2 text-slate-700">Shipping Address</label>
                  <textarea
                    required
                    rows={3}
                    placeholder="Flat/House no., Street, City, State, Pin Code"
                    value={checkoutForm.address}
                    onChange={(e) => setCheckoutForm(prev => ({ ...prev, address: e.target.value }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-3 sm:py-3.5 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-brand-green transition-colors text-base sm:text-xs font-normal tracking-wide normal-case resize-none"
                  />
                </div>

                <div>
                  <label className="block mb-3 text-slate-700">UPI Payment Method</label>
                  <div className="grid grid-cols-2 gap-2.5 sm:gap-3 text-[9px]">
                    <button
                      type="button"
                      onClick={() => setCheckoutForm(prev => ({ ...prev, paymentMethod: 'phonepe' }))}
                      className={`p-3 sm:p-3.5 rounded-full border text-center transition-all ${
                        checkoutForm.paymentMethod === 'phonepe'
                          ? 'border-brand-green bg-brand-green/5 text-brand-green font-bold'
                          : 'border-slate-200 hover:border-slate-300 text-slate-550 bg-white'
                      }`}
                    >
                      PhonePe
                    </button>
                    <button
                      type="button"
                      onClick={() => setCheckoutForm(prev => ({ ...prev, paymentMethod: 'gpay' }))}
                      className={`p-3 sm:p-3.5 rounded-full border text-center transition-all ${
                        checkoutForm.paymentMethod === 'gpay'
                          ? 'border-brand-green bg-brand-green/5 text-brand-green font-bold'
                          : 'border-slate-200 hover:border-slate-300 text-slate-550 bg-white'
                      }`}
                    >
                      Google Pay (GPay)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCheckoutForm(prev => ({ ...prev, paymentMethod: 'paytm' }))}
                      className={`p-3 sm:p-3.5 rounded-full border text-center transition-all ${
                        checkoutForm.paymentMethod === 'paytm'
                          ? 'border-brand-green bg-brand-green/5 text-brand-green font-bold'
                          : 'border-slate-200 hover:border-slate-300 text-slate-550 bg-white'
                      }`}
                    >
                      Paytm
                    </button>
                    <button
                      type="button"
                      onClick={() => setCheckoutForm(prev => ({ ...prev, paymentMethod: 'other' }))}
                      className={`p-3 sm:p-3.5 rounded-full border text-center transition-all ${
                        checkoutForm.paymentMethod === 'other'
                          ? 'border-brand-green bg-brand-green/5 text-brand-green font-bold'
                          : 'border-slate-200 hover:border-slate-300 text-slate-550 bg-white'
                      }`}
                    >
                      Other UPI App
                    </button>
                  </div>
                </div>

                <div className="pt-4 sm:pt-6 border-t border-slate-100 space-y-2 text-[10px] font-tech uppercase tracking-widest text-slate-500">
                  <div className="flex justify-between items-center">
                    <span>Subtotal</span>
                    <span className="font-bold text-slate-700">{formatPrice(cartTotal)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span>GST (18%)</span>
                    <span className="font-bold text-slate-700">{formatPrice(gstAmount)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span>Delivery Fee</span>
                    <span className="font-bold text-slate-700">{deliveryFee === 0 ? 'FREE' : formatPrice(deliveryFee)}</span>
                  </div>
                  <div className="flex justify-between items-center text-slate-800 pt-2 border-t border-dashed border-slate-200">
                    <span>Grand Total</span>
                    <span className="text-brand-green text-base sm:text-lg font-bold">{formatPrice(grandTotal)}</span>
                  </div>
                </div>

                {orderError && <p role="alert" className="text-red-700">{orderError}</p>}
                <button type="submit" disabled={placing}
                  className="w-full bg-brand-green hover:bg-brand-green-dark text-white rounded-full py-4 text-center text-[10px] font-bold uppercase tracking-[0.2em] sm:tracking-[0.25em] transition-all shadow-md mt-6 sm:mt-8"
                >
                  {placing ? 'Saving order…' : 'Send Order to WhatsApp (+91 70831 03399)'}
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* SUCCESS OVERLAY */}
      <AnimatePresence>
        {orderSuccess && (
          <div className="fixed inset-0 z-[55] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOrderSuccess(false)}
              className="fixed inset-0 bg-slate-900/80 backdrop-blur-xs"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              className="relative w-full max-w-[420px] bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 text-center shadow-xl z-[55]"
            >
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-brand-green/10 border border-brand-green/20 mx-auto flex items-center justify-center text-brand-green mb-4 sm:mb-6 animate-pulse">
                <Check size={24} />
              </div>
              <h3 className="font-serif text-xl sm:text-2xl text-slate-900 font-bold uppercase tracking-widest mb-3">Order Details Ready</h3>
              <p className="text-slate-500 text-[10px] leading-relaxed tracking-wider font-light mb-6 sm:mb-8 normal-case">
                Your order details are ready. Redirecting you to WhatsApp to send them to our team. We will contact you manually to confirm shipping and payment.
              </p>
              <button
                onClick={() => setOrderSuccess(false)}
                className="w-full bg-brand-green hover:bg-brand-green-dark text-white py-3.5 sm:py-4 text-[9px] font-bold uppercase tracking-[0.25em] rounded-full transition-colors duration-300 shadow-md"
              >
                Continue Shopping
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default LandingPage;
