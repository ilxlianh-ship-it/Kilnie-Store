import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { useStore } from '../context/StoreContext';
import { EDITORIAL_ASSETS } from '../lib/editorialAssets';
import { BoutiqueImage } from '../components/BoutiqueImage';
import { ArrowRight, Sparkles } from 'lucide-react';

interface CollectionSummary {
  name: string;
  count: number;
  image: string | null;
}

const MOOD_DEFAULTS = [
  {
    name: 'Coquette',
    descEn: 'Soft blush ribbons, delicate typography, and romantic everyday silhouettes.',
    descFr: 'Rubans poudrés, typographie délicate et coupes romantiques du quotidien.',
    image: EDITORIAL_ASSETS.pinkCardigan,
    accent: 'bg-[#F7DDE8]'
  },
  {
    name: 'Clean Girl',
    descEn: 'Warm ivory tones, minimal lines, and effortless luxury staples.',
    descFr: 'Tons ivoire chaleureux, lignes épurées et essentiels minimalistes.',
    image: EDITORIAL_ASSETS.whiteOversizedTee,
    accent: 'bg-[#FFF0B8]'
  },
  {
    name: 'Atelier Pastel',
    descEn: 'Baby blue, soft pink, and pure white capsules made on demand.',
    descFr: 'Bleu pastel, rose poudré et blanc pur confectionnés à la demande.',
    image: EDITORIAL_ASSETS.powderBlueSet,
    accent: 'bg-[#DCEEFF]'
  },
  {
    name: 'Signature',
    descEn: 'Timeless KILNIE essentials curated for international wardrobes.',
    descFr: 'Les intemporels KILNIE pensés pour une garde-robe internationale.',
    image: EDITORIAL_ASSETS.whiteEditorial,
    accent: 'bg-[#E9E1F7]'
  }
];

export const CollectionsPage: React.FC = () => {
  const { navigate, language, t } = useStore();
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/collections')
      .then(res => res.json())
      .then(data => {
        setCollections(Array.isArray(data) ? data : []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-14">
      <div className="text-center max-w-2xl mx-auto space-y-3">
        <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-[0.25em] text-[#85808A] font-medium">
          <Sparkles className="w-3.5 h-3.5" /> {t('home_collections_eyebrow')}
        </span>
        <h1 className="font-serif text-4xl sm:text-5xl font-normal">{t('nav_collections')}</h1>
        <p className="text-sm text-[#85808A]">
          {language === 'fr'
            ? 'Explorez chaque univers KILNIE et filtrez nos pièces publiées selon votre humeur du jour.'
            : 'Explore every KILNIE capsule and browse published pieces curated by mood and silhouette.'}
        </p>
      </div>

      {/* Live Collections from Published Products */}
      {!loading && collections.length > 0 && (
        <div className="space-y-6">
          <h2 className="font-serif text-2xl font-normal">
            {language === 'fr' ? 'Collections disponibles en boutique' : 'Active Storefront Collections'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {collections.map((col, idx) => (
              <motion.div
                key={col.name}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.05 }}
                onClick={() => navigate(`shop?collection=${encodeURIComponent(col.name)}`)}
                className="group bg-white rounded-3xl overflow-hidden border border-[#F2C6D8]/40 shadow-sm hover:shadow-xl transition-all cursor-pointer"
              >
                <div className="aspect-[4/3] bg-[#FFFCF7] overflow-hidden">
                  <BoutiqueImage
                    src={col.image}
                    alt={col.name}
                    fallbackLabel={col.name}
                    subLabel={t('product_mockup_pending')}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>
                <div className="p-6 flex items-center justify-between">
                  <div>
                    <h3 className="font-serif text-xl font-medium">{col.name}</h3>
                    <p className="text-xs text-[#85808A] mt-1">{col.count} {col.count === 1 ? 'piece' : 'pieces'}</p>
                  </div>
                  <span className="w-10 h-10 rounded-full bg-[#F7DDE8] flex items-center justify-center group-hover:bg-[#F2C6D8] transition-colors">
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {/* Curated Brand Capsules */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {MOOD_DEFAULTS.map((mood, idx) => (
          <motion.div
            key={mood.name}
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.4, delay: idx * 0.06 }}
            onClick={() => navigate(`shop?collection=${encodeURIComponent(mood.name)}`)}
            className="group bg-white rounded-3xl overflow-hidden border border-[#F2C6D8]/40 shadow-sm hover:shadow-xl transition-all cursor-pointer grid grid-cols-1 sm:grid-cols-2"
          >
            <div className="h-64 sm:h-auto overflow-hidden">
              <BoutiqueImage
                src={mood.image}
                alt={mood.name}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
            </div>
            <div className="p-8 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <span className={`inline-block text-[10px] uppercase tracking-widest font-semibold px-3 py-1 rounded-full ${mood.accent} text-[#34313A]`}>
                  KILNIE Capsule
                </span>
                <h3 className="font-serif text-2xl font-normal">{mood.name}</h3>
                <p className="text-xs text-[#85808A] leading-relaxed">
                  {language === 'fr' ? mood.descFr : mood.descEn}
                </p>
              </div>
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#34313A] group-hover:text-rose-400 transition-colors">
                {t('hero_cta_primary')} <ArrowRight className="w-4 h-4" />
              </span>
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
};
