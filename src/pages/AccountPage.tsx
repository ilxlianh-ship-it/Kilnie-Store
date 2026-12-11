import React, { useState, useEffect } from 'react';
import { useStore } from '../context/StoreContext';
import { OrderRecord } from '../types';
import { User, Package, Heart, MapPin, Settings as SettingsIcon, LogOut, Truck, ExternalLink } from 'lucide-react';

export const AccountPage: React.FC = () => {
  const { currentUser, logoutUser, navigate, wishlist, viewProductDetail, getCustomerOrders, formatPrice, language } = useStore();
  const [activeTab, setActiveTab] = useState<'profile' | 'orders' | 'wishlist' | 'addresses'>('profile');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);

  useEffect(() => {
    if (currentUser && activeTab === 'orders') {
      setOrdersLoading(true);
      getCustomerOrders()
        .then(list => {
          setOrders(list);
          setOrdersLoading(false);
        })
        .catch(() => setOrdersLoading(false));
    }
  }, [currentUser, activeTab]);

  if (!currentUser) {
    return (
      <div className="max-w-md mx-auto py-24 text-center space-y-4">
        <h2 className="font-serif text-2xl">
          {language === 'fr' ? 'Veuillez vous connecter pour accéder à votre compte' : 'Please sign in to view your account'}
        </h2>
        <button
          onClick={() => navigate('login')}
          className="px-6 py-3 bg-[#34313A] text-white rounded-full text-sm font-medium"
        >
          {language === 'fr' ? 'Se connecter' : 'Sign In'}
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 bg-white p-8 rounded-3xl border border-[#F2C6D8]/40 shadow-sm">
        <div className="flex items-center gap-4">
          {currentUser.avatarUrl ? (
            <img
              src={currentUser.avatarUrl}
              alt={currentUser.firstName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-full object-cover border-2 border-[#F7DDE8]"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-[#F7DDE8] text-[#34313A] flex items-center justify-center font-serif text-2xl font-bold">
              {(currentUser.firstName?.[0] || 'K')}{(currentUser.lastName?.[0] || '')}
            </div>
          )}
          <div>
            <h1 className="font-serif text-2xl font-medium">{currentUser.firstName} {currentUser.lastName}</h1>
            <p className="text-xs text-[#85808A]">{currentUser.email} • {currentUser.country}</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('settings')}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FFFCF7] border border-[#F2C6D8] text-[#34313A] hover:bg-[#F7DDE8]/50 rounded-full text-xs font-semibold transition-colors"
          >
            <SettingsIcon className="w-4 h-4" /> {language === 'fr' ? 'Paramètres' : 'Account Settings'}
          </button>
          <button
            onClick={logoutUser}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-rose-50 text-rose-600 hover:bg-rose-100 rounded-full text-xs font-semibold transition-colors"
          >
            <LogOut className="w-4 h-4" /> {language === 'fr' ? 'Déconnexion' : 'Logout'}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-4 border-b border-[#F2C6D8]/40 pb-4 overflow-x-auto">
        {[
          { id: 'profile', label: language === 'fr' ? 'Mon Profil' : 'My Profile', icon: User },
          { id: 'orders', label: language === 'fr' ? 'Historique' : 'Order History', icon: Package },
          { id: 'wishlist', label: `${language === 'fr' ? 'Favoris' : 'Wishlist'} (${wishlist.length})`, icon: Heart },
          { id: 'addresses', label: language === 'fr' ? 'Adresses' : 'Saved Addresses', icon: MapPin },
        ].map(tab => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-sm font-medium transition-all whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-[#34313A] text-white shadow-md'
                  : 'bg-white text-[#34313A] hover:bg-[#F7DDE8]/50 border border-[#F2C6D8]/40'
              }`}
            >
              <Icon className="w-4 h-4" /> {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Contents */}
      <div className="bg-white p-8 rounded-3xl border border-[#F2C6D8]/40 shadow-sm space-y-6">
        {activeTab === 'profile' && (
          <div className="space-y-6 max-w-xl">
            <h3 className="font-serif text-xl font-medium">
              {language === 'fr' ? 'Informations personnelles' : 'Personal Information'}
            </h3>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-xs uppercase text-[#85808A] block">{language === 'fr' ? 'Prénom' : 'First Name'}</span>
                <p className="font-medium mt-1">{currentUser.firstName}</p>
              </div>
              <div>
                <span className="text-xs uppercase text-[#85808A] block">{language === 'fr' ? 'Nom' : 'Last Name'}</span>
                <p className="font-medium mt-1">{currentUser.lastName}</p>
              </div>
              <div>
                <span className="text-xs uppercase text-[#85808A] block">Email</span>
                <p className="font-medium mt-1">{currentUser.email}</p>
              </div>
              <div>
                <span className="text-xs uppercase text-[#85808A] block">{language === 'fr' ? 'Pays' : 'Country'}</span>
                <p className="font-medium mt-1">{currentUser.country}</p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'orders' && (
          <div className="space-y-4">
            <h3 className="font-serif text-xl font-medium">
              {language === 'fr' ? 'Vos commandes' : 'Order History'}
            </h3>
            {ordersLoading ? (
              <p className="text-sm text-[#85808A] py-8 text-center">Loading...</p>
            ) : orders.length === 0 ? (
              <div className="text-center py-12 text-[#85808A] space-y-2">
                <Package className="w-12 h-12 mx-auto opacity-40" />
                <p className="text-sm">
                  {language === 'fr' ? 'Vous n’avez pas encore de commande.' : 'You have no previous orders yet.'}
                </p>
                <button
                  onClick={() => navigate('shop')}
                  className="mt-2 px-6 py-2.5 bg-[#34313A] text-white text-xs font-medium rounded-full"
                >
                  {language === 'fr' ? 'Découvrir la boutique' : 'Start Shopping'}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {orders.map(ord => (
                  <div key={ord.orderId} className="p-5 bg-[#FFFCF7] rounded-2xl border border-[#F2C6D8]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm">{ord.orderId}</span>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#F7DDE8] text-[#34313A]">
                          {ord.paymentStatus}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-white border border-[#F2C6D8] text-[#85808A]">
                          {ord.fulfillmentStatus}
                        </span>
                      </div>
                      <p className="text-xs text-[#85808A]">
                        {new Date(ord.createdAt).toLocaleDateString()} • {ord.items.length} item(s) • <b>{formatPrice(ord.totalUSD)}</b>
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      {ord.trackingNumber && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#34313A]">
                          <Truck className="w-3.5 h-3.5 text-rose-400" /> {ord.trackingNumber}
                        </span>
                      )}
                      {ord.trackingUrl && (
                        <a
                          href={ord.trackingUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-4 py-2 bg-[#34313A] text-white rounded-full text-xs font-medium"
                        >
                          Track <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'wishlist' && (
          <div className="space-y-4">
            <h3 className="font-serif text-xl font-medium">
              {language === 'fr' ? 'Vos favoris' : 'Your Wishlist'}
            </h3>
            {wishlist.length === 0 ? (
              <div className="text-center py-12 text-[#85808A] space-y-2">
                <Heart className="w-12 h-12 mx-auto opacity-40" />
                <p className="text-sm">
                  {language === 'fr' ? 'Votre liste de souhaits est vide.' : 'Your wishlist is currently empty.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                {wishlist.map(id => (
                  <div
                    key={id}
                    onClick={() => viewProductDetail(id)}
                    className="p-4 rounded-2xl border border-stone-200 cursor-pointer hover:shadow-md transition-shadow flex items-center gap-4"
                  >
                    <span className="text-sm font-medium">{language === 'fr' ? 'Voir l’article' : 'View Saved Item'}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'addresses' && (
          <div className="space-y-4">
            <h3 className="font-serif text-xl font-medium">
              {language === 'fr' ? 'Adresses enregistrées' : 'Saved Shipping Addresses'}
            </h3>
            {currentUser.addresses.length === 0 ? (
              <p className="text-sm text-[#85808A]">
                {language === 'fr' ? 'Aucune adresse enregistrée.' : 'No saved shipping addresses yet.'}
              </p>
            ) : (
              currentUser.addresses.map((addr, idx) => (
                <div key={idx} className="p-6 bg-[#FFFCF7] rounded-2xl border border-[#F2C6D8]/50 space-y-1">
                  <p className="font-semibold text-sm">{addr.fullName}</p>
                  <p className="text-xs text-[#85808A]">{addr.addressLine}, {addr.city}, {addr.postalCode}, {addr.country}</p>
                  <p className="text-xs text-[#85808A]">Phone: {addr.phone}</p>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
