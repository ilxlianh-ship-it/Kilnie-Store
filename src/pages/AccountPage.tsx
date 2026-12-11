import React, { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { User, Package, Heart, MapPin, Settings as SettingsIcon, LogOut, ChevronRight } from 'lucide-react';

export const AccountPage: React.FC = () => {
  const { currentUser, logoutUser, navigate, wishlist, viewProductDetail } = useStore();
  const [activeTab, setActiveTab] = useState<'profile' | 'orders' | 'wishlist' | 'addresses'>('profile');

  if (!currentUser) {
    return (
      <div className="max-w-md mx-auto py-24 text-center space-y-4">
        <h2 className="font-serif text-2xl">Please sign in to view your account</h2>
        <button
          onClick={() => navigate('home')}
          className="px-6 py-3 bg-[#34313A] text-white rounded-full text-sm font-medium"
        >
          Return Home
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 bg-white p-8 rounded-3xl border border-[#F2C6D8]/40 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-[#F7DDE8] text-[#34313A] flex items-center justify-center font-serif text-2xl font-bold">
            {currentUser.firstName[0]}{currentUser.lastName[0]}
          </div>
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
            <SettingsIcon className="w-4 h-4" /> Account Settings
          </button>
          <button
            onClick={logoutUser}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-rose-50 text-rose-600 hover:bg-rose-100 rounded-full text-xs font-semibold transition-colors"
          >
            <LogOut className="w-4 h-4" /> Logout
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-4 border-b border-[#F2C6D8]/40 pb-4 overflow-x-auto">
        {[
          { id: 'profile', label: 'My Profile', icon: User },
          { id: 'orders', label: 'Order History', icon: Package },
          { id: 'wishlist', label: `Wishlist (${wishlist.length})`, icon: Heart },
          { id: 'addresses', label: 'Saved Addresses', icon: MapPin },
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
            <h3 className="font-serif text-xl font-medium">Personal Information</h3>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-xs uppercase text-[#85808A] block">First Name</span>
                <p className="font-medium mt-1">{currentUser.firstName}</p>
              </div>
              <div>
                <span className="text-xs uppercase text-[#85808A] block">Last Name</span>
                <p className="font-medium mt-1">{currentUser.lastName}</p>
              </div>
              <div>
                <span className="text-xs uppercase text-[#85808A] block">Email Address</span>
                <p className="font-medium mt-1">{currentUser.email}</p>
              </div>
              <div>
                <span className="text-xs uppercase text-[#85808A] block">Country</span>
                <p className="font-medium mt-1">{currentUser.country}</p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'orders' && (
          <div className="space-y-4">
            <h3 className="font-serif text-xl font-medium">Recent Orders</h3>
            <div className="text-center py-12 text-[#85808A] space-y-2">
              <Package className="w-12 h-12 mx-auto opacity-40" />
              <p className="text-sm">You have no previous orders yet.</p>
              <button
                onClick={() => navigate('shop')}
                className="mt-2 px-6 py-2.5 bg-[#34313A] text-white text-xs font-medium rounded-full"
              >
                Start Shopping
              </button>
            </div>
          </div>
        )}

        {activeTab === 'wishlist' && (
          <div className="space-y-4">
            <h3 className="font-serif text-xl font-medium">Your Wishlist</h3>
            {wishlist.length === 0 ? (
              <div className="text-center py-12 text-[#85808A] space-y-2">
                <Heart className="w-12 h-12 mx-auto opacity-40" />
                <p className="text-sm">Your wishlist is currently empty.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                {wishlist.map(id => (
                  <div
                    key={id}
                    onClick={() => viewProductDetail(id)}
                    className="p-4 rounded-2xl border border-stone-200 cursor-pointer hover:shadow-md transition-shadow flex items-center gap-4"
                  >
                    <span className="text-sm font-medium">Product ID: {id}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'addresses' && (
          <div className="space-y-4">
            <h3 className="font-serif text-xl font-medium">Saved Shipping Addresses</h3>
            {currentUser.addresses.map((addr, idx) => (
              <div key={idx} className="p-6 bg-[#FFFCF7] rounded-2xl border border-[#F2C6D8]/50 space-y-1">
                <p className="font-semibold text-sm">{addr.fullName}</p>
                <p className="text-xs text-[#85808A]">{addr.addressLine}, {addr.city}, {addr.postalCode}, {addr.country}</p>
                <p className="text-xs text-[#85808A]">Phone: {addr.phone}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
