import React, { useEffect, useMemo, useState } from 'react';
import {
  Star, ShieldCheck, Store, Truck, Clock,
  ArrowLeft, ShoppingCart, Plus, Minus, Check, MapPin, Share2,
} from 'lucide-react';
import { api } from '../services/api';
import { useCart } from '../context/CartContext';
import {
  neutralPlaceholder,
  nextProductImage,
  preloadProductImage,
  productImageCandidates,
} from '../services/images';
import {
  cacheProductDetail,
  getCachedBusiness,
  getCachedProductDetail,
} from '../services/productCache';
import {
  deliveryEstimate,
  normalizeBusiness,
  normalizeProduct,
  OFFICIAL_STORE_ID,
} from '../services/productDetail';
import { formatFrw, fulfillmentStatusLabel, type Business, type Product } from '../types';

interface ProductDetailViewProps {
  productId: string;
  onNavigate: (route: string) => void;
}

function fallbackBusiness(id: string | undefined, name: string | undefined): Business {
  return normalizeBusiness({ id: id || OFFICIAL_STORE_ID, name }, name);
}

export const ProductDetailView: React.FC<ProductDetailViewProps> = ({ productId, onNavigate }) => {
  const { addItem, setIsCartOpen } = useCart();

  const initialDetail = useMemo(() => getCachedProductDetail(productId), [productId]);
  const initialProduct = useMemo(() => normalizeProduct(initialDetail?.product), [initialDetail]);
  const initialBusiness = useMemo(() => {
    const cached = initialDetail?.business
      || initialDetail?.store
      || getCachedBusiness(initialProduct?.businessId, initialProduct?.sellerName);
    return cached ? normalizeBusiness(cached, initialProduct?.sellerName) : fallbackBusiness(initialProduct?.businessId, initialProduct?.sellerName);
  }, [initialDetail, initialProduct]);

  const [product, setProduct] = useState<Product | null>(initialProduct);
  const [business, setBusiness] = useState<Business | null>(initialBusiness);
  const [quantity, setQuantity] = useState(1);
  const [imageIndex, setImageIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(!initialProduct);
  const [isCopied, setIsCopied] = useState(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const cached = getCachedProductDetail(productId);
    const cachedProduct = normalizeProduct(cached?.product);
    const cachedStore = cached?.business
      || cached?.store
      || getCachedBusiness(cachedProduct?.businessId, cachedProduct?.sellerName);

    setProduct(cachedProduct);
    setBusiness(cachedStore ? normalizeBusiness(cachedStore, cachedProduct?.sellerName) : fallbackBusiness(cachedProduct?.businessId, cachedProduct?.sellerName));
    setQuantity(1);
    setImageIndex(0);
    setIsLoading(!cachedProduct);
    setLoadError('');

    api.getProduct(productId)
      .then(data => {
        const nextProduct = normalizeProduct(data.product);
        if (!nextProduct) return;
        const storeSource = data.business
          || data.store
          || getCachedBusiness(nextProduct.businessId, nextProduct.sellerName);
        const nextBusiness = storeSource
          ? normalizeBusiness(storeSource, nextProduct.sellerName)
          : fallbackBusiness(nextProduct.businessId, nextProduct.sellerName);

        cacheProductDetail({
          product: nextProduct,
          business: nextBusiness,
          store: nextBusiness,
          related: data.related,
        });

        if (!cancelled) {
          setProduct(nextProduct);
          setBusiness(nextBusiness);
          setImageIndex(0);
        }
      })
      .catch(err => {
        console.error('Error refreshing product', err);
        if (!cancelled && !cachedProduct) {
          setProduct(null);
          setLoadError('We could not load this product. Please try again.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => { cancelled = true; };
  }, [productId]);

  const viewProduct = useMemo(() => normalizeProduct(product), [product]);
  const viewBusiness = useMemo(() => normalizeBusiness(business, viewProduct?.sellerName), [business, viewProduct?.sellerName]);
  const candidates = useMemo(() => viewProduct ? productImageCandidates(viewProduct) : [], [viewProduct]);
  const activeIndex = candidates.length ? Math.min(Math.max(imageIndex, 0), candidates.length - 1) : 0;
  const activeImage = candidates[activeIndex] || neutralPlaceholder(viewProduct?.title || 'Product');
  const specifications = useMemo(() => Object.entries(viewProduct?.specifications || {}), [viewProduct]);
  const maxQuantity = viewProduct ? Math.max(1, viewProduct.stock) : 1;

  useEffect(() => {
    preloadProductImage(activeImage);
  }, [activeImage]);

  useEffect(() => {
    setQuantity(current => Math.max(1, Math.min(current, maxQuantity)));
  }, [maxQuantity]);

  const handleAddToCart = () => {
    if (!viewProduct || viewProduct.stock <= 0) return;
    addItem(viewProduct, Math.max(1, Math.min(quantity, viewProduct.stock)));
  };

  const handleBuyNow = () => {
    if (!viewProduct || viewProduct.stock <= 0) return;
    addItem(viewProduct, Math.max(1, Math.min(quantity, viewProduct.stock)));
    setIsCartOpen(true);
  };

  const handleShare = () => {
    if (!navigator.clipboard?.writeText) {
      setIsCopied(true);
      window.setTimeout(() => setIsCopied(false), 2000);
      return;
    }
    navigator.clipboard.writeText(window.location.href)
      .then(() => {
        setIsCopied(true);
        window.setTimeout(() => setIsCopied(false), 2000);
      })
      .catch(() => undefined);
  };

  if (!viewProduct && isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-16 text-center text-xs text-[#888888]">
        Opening product details...
      </div>
    );
  }

  if (!viewProduct) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-16 text-center space-y-4">
        <h2 className="text-lg font-bold text-[#222222]">Product Not Found</h2>
        <p className="text-xs text-[#666666]">{loadError || 'This product is no longer available.'}</p>
        <button
          onClick={() => onNavigate('/products')}
          className="px-4 py-2 bg-[#FF6A00] text-white rounded-lg text-xs font-bold cursor-pointer"
        >
          Back to Products
        </button>
      </div>
    );
  }

  const inStock = viewProduct.stock > 0;
  const reviewsLabel = viewProduct.reviewsCount > 0
    ? `${viewProduct.reviewsCount} reviews`
    : 'No reviews yet';
  const ratingLabel = viewProduct.rating > 0 ? viewProduct.rating.toFixed(1) : 'New';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center gap-2 text-xs text-[#666666] mb-6">
        <button
          onClick={() => onNavigate('/products')}
          className="hover:text-[#FF6A00] flex items-center gap-1 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Products</span>
        </button>
        <span>/</span>
        <span className="text-[#888888]">{viewProduct.category}</span>
        <span>/</span>
        <span className="text-[#222222] font-medium truncate max-w-xs">{viewProduct.title}</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-6 space-y-4">
          <div
            className="aspect-square w-full bg-[#FAFAF9] rounded-2xl border border-[#E5E5E5] overflow-hidden relative"
            style={{ backgroundImage: `url("${neutralPlaceholder(viewProduct.title)}")`, backgroundSize: 'cover' }}
          >
            <img
              src={activeImage}
              alt={viewProduct.title}
              width={1200}
              height={1200}
              loading="eager"
              decoding="async"
              fetchPriority="high"
              referrerPolicy="no-referrer"
              className={`w-full h-full object-contain p-4 ${inStock ? '' : 'opacity-45 grayscale'}`}
              onError={() => {
                const next = nextProductImage(viewProduct, activeIndex);
                if (next) setImageIndex(activeIndex + 1);
              }}
            />
            {!inStock && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <span className="bg-[#222222]/85 text-white text-xs font-bold px-4 py-2 rounded-md tracking-wide">
                  Out of stock
                </span>
              </div>
            )}
            {viewProduct.isOfficial && (
              <div className="absolute top-4 left-4 bg-[#222222]/90 text-white text-xs font-bold px-3 py-1 rounded-md flex items-center gap-1.5 shadow-sm">
                <ShieldCheck className="w-4 h-4 text-[#FF6A00]" />
                <span>Bonfils Official Guarantee</span>
              </div>
            )}
          </div>

          {candidates.length > 1 && (
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {candidates.map((img, i) => (
                <button
                  key={`${img}-${i}`}
                  onClick={() => setImageIndex(i)}
                  className={`w-16 h-16 rounded-lg border-2 overflow-hidden shrink-0 cursor-pointer ${
                    i === activeIndex ? 'border-[#FF6A00]' : 'border-[#E5E5E5]'
                  }`}
                >
                  <img
                    src={img}
                    alt={`${viewProduct.title} view ${i + 1}`}
                    width={160}
                    height={160}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}

          <div className="p-4 bg-white rounded-xl border border-[#E5E5E5] text-xs space-y-3">
            <h4 className="font-bold text-[#222222] uppercase tracking-wider text-[11px]">
              Fulfillment & Logistics
            </h4>
            <div className="grid grid-cols-2 gap-3 text-[#555555]">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-[#FF6A00] shrink-0" />
                <div>
                  <div className="font-semibold text-[#222222]">Shipment Origin</div>
                  <div className="text-[11px] text-[#777777]">{viewProduct.shippingOrigin}</div>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Clock className="w-4 h-4 text-[#FF6A00] shrink-0" />
                <div>
                  <div className="font-semibold text-[#222222]">Delivery Time</div>
                  <div className="text-[11px] text-[#777777]">{deliveryEstimate(viewProduct)}</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 space-y-6">
          <div className="bg-white rounded-2xl border border-[#E5E5E5] p-6 shadow-xs space-y-5">
            <div className="flex items-center justify-between">
              <div
                onClick={() => onNavigate(`/shops/${viewBusiness.id}`)}
                className="flex items-center gap-2 cursor-pointer group"
              >
                <div className="w-7 h-7 rounded-md bg-[#FFF3E8] text-[#FF6A00] flex items-center justify-center font-bold text-xs">
                  <Store className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-[#222222] group-hover:text-[#FF6A00] transition-colors flex items-center gap-1">
                    <span>{viewBusiness.name}</span>
                    {viewProduct.isOfficial && <ShieldCheck className="w-3.5 h-3.5 text-[#FF6A00]" />}
                  </div>
                  <div className="text-[11px] text-[#888888]">Verified Marketplace Seller</div>
                </div>
              </div>

              <button
                onClick={handleShare}
                className="p-2 text-[#777777] hover:text-[#222222] hover:bg-[#F7F7F7] rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-xs"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{isCopied ? 'Link Copied!' : 'Share'}</span>
              </button>
            </div>

            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#222222] tracking-tight leading-snug">
                {viewProduct.title}
              </h1>
              <div className="mt-2">
                <span className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-bold ${
                  viewProduct.fulfillmentStatus === 'requires_shipping_import'
                    ? 'bg-[#FFF3E8] text-[#C25A00]'
                    : 'bg-emerald-50 text-[#18794E]'
                }`}>
                  {viewProduct.fulfillmentStatus === 'requires_shipping_import'
                    ? <Truck className="w-3 h-3" />
                    : <Check className="w-3 h-3" />}
                  {fulfillmentStatusLabel(viewProduct.fulfillmentStatus)}
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs text-[#777777] mt-2">
                <div className="flex items-center text-[#F5A623]">
                  <Star className="w-3.5 h-3.5 fill-current" />
                  <span className="ml-1 font-bold text-[#222222] tabular-nums">{ratingLabel}</span>
                  <span className="text-[#888888] ml-1">({reviewsLabel})</span>
                </div>
                <span>·</span>
                <span className="tabular-nums font-semibold text-[#444444]">{viewProduct.salesCount} sold</span>
                <span>·</span>
                <span className="text-[#22A06B] font-semibold">
                  {inStock ? `In Stock (${viewProduct.stock} units)` : 'Out of Stock'}
                </span>
              </div>
            </div>

            <div className="p-4 bg-[#FFF8F2] rounded-xl border border-[#FF6A00]/20 flex items-baseline gap-3">
              <span className="text-3xl font-black text-[#FF6A00] tabular-nums">
                {formatFrw(viewProduct.price)}
              </span>
              {viewProduct.originalPrice && (
                <span className="text-sm text-[#999999] line-through tabular-nums">
                  {formatFrw(viewProduct.originalPrice)}
                </span>
              )}
              <span className="text-xs text-[#666666] ml-auto">
                All duties & Rwanda VAT inclusive
              </span>
            </div>

            <div>
              <h4 className="text-xs font-bold text-[#222222] uppercase tracking-wide mb-1.5">Overview</h4>
              <p className="text-xs text-[#555555] leading-relaxed whitespace-pre-line">
                {viewProduct.description}
              </p>
            </div>

            <div className="pt-3 border-t border-[#F0F0F0] space-y-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[#444444]">Select Quantity:</label>
                <div className="flex items-center border border-[#E5E5E5] rounded-lg overflow-hidden bg-white">
                  <button
                    onClick={() => setQuantity(prev => Math.max(1, prev - 1))}
                    disabled={!inStock || quantity <= 1}
                    className="px-3 py-2 hover:bg-[#F7F7F7] text-[#555555] cursor-pointer disabled:text-[#CCCCCC] disabled:cursor-not-allowed"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="px-4 text-xs font-bold tabular-nums text-[#222222]">
                    {inStock ? quantity : 0}
                  </span>
                  <button
                    onClick={() => setQuantity(prev => Math.min(maxQuantity, prev + 1))}
                    disabled={!inStock || quantity >= maxQuantity}
                    className="px-3 py-2 hover:bg-[#F7F7F7] text-[#555555] cursor-pointer disabled:text-[#CCCCCC] disabled:cursor-not-allowed"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={handleAddToCart}
                  disabled={!inStock}
                  className="py-3 px-4 bg-[#FFF3E8] hover:bg-[#FFE6CF] text-[#FF6A00] text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 border border-[#FF6A00]/30 disabled:bg-[#F3F3F3] disabled:text-[#AAAAAA] disabled:border-[#E5E5E5] disabled:cursor-not-allowed"
                >
                  <ShoppingCart className="w-4 h-4" />
                  <span>{inStock ? 'Add to Cart' : 'Sold out'}</span>
                </button>
                <button
                  onClick={handleBuyNow}
                  disabled={!inStock}
                  className="py-3 px-4 bg-[#FF6A00] hover:bg-[#FF8A00] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer shadow-sm flex items-center justify-center disabled:bg-[#CCCCCC] disabled:cursor-not-allowed disabled:shadow-none"
                >
                  {inStock ? `Buy Now (${formatFrw(viewProduct.price * quantity)})` : 'Unavailable'}
                </button>
              </div>
            </div>
          </div>

          {specifications.length > 0 && (
            <div className="bg-white rounded-2xl border border-[#E5E5E5] p-6 shadow-xs space-y-3">
              <h3 className="text-sm font-bold text-[#222222] tracking-tight">
                Technical Specifications
              </h3>
              <div className="divide-y divide-[#F0F0F0] text-xs">
                {specifications.map(([key, val]) => (
                  <div key={key} className="py-2.5 flex justify-between gap-4">
                    <span className="text-[#666666] font-medium">{key}</span>
                    <span className="text-[#222222] font-semibold text-right">{val}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-[#FAFAFA] rounded-xl border border-[#E5E5E5] p-4 flex items-center justify-between text-xs">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-white border border-[#E5E5E5] flex items-center justify-center font-bold text-[#FF6A00] shrink-0">
                {(viewBusiness.name.charAt(0) || 'B').toUpperCase()}
              </div>
              <div className="min-w-0">
                <h4 className="font-bold text-[#222222] truncate">{viewBusiness.name}</h4>
                <p className="text-[11px] text-[#777777]">{viewBusiness.shippingTerms}</p>
              </div>
            </div>
            <button
              onClick={() => onNavigate(`/shops/${viewBusiness.id}`)}
              className="text-xs font-bold text-[#FF6A00] hover:underline cursor-pointer shrink-0"
            >
              Visit Store →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
