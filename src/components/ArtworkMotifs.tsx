import React, { useState } from 'react';
import { BatteryCharging, Headphones, ShoppingBag, Smartphone, Disc3 } from 'lucide-react';
import dropSmartphoneJpg from '../assets/images/drop_smartphone_gear_1796557702962.jpg';
import dropSmartphoneWebp from '../assets/images/drop_smartphone_gear_1796557702962.webp';
import dropPowerbankJpg from '../assets/images/drop_solar_powerbank_1796557703255.jpg';
import dropPowerbankWebp from '../assets/images/drop_solar_powerbank_1796557703255.webp';
import dropHamperJpg from '../assets/images/drop_pantry_hamper_1796557703608.jpg';
import dropHamperWebp from '../assets/images/drop_pantry_hamper_1796557703608.webp';

export const ZoinLogoMark: React.FC<{ size?: 'sm' | 'md' }> = ({ size = 'sm' }) => {
  const dim = size === 'sm' ? 'h-8 w-8' : 'h-11 w-11';
  return (
    <div className={`${dim} relative shrink-0 overflow-hidden rounded-[10px] border border-white/15 bg-gradient-to-br from-amber-500/25 via-[#15151C] to-emerald-500/25 flex items-center justify-center shadow-sm`}>
      <img
        src="/assets/aistudio/Gemini_Generated_Image_1dl2na1dl2na1dl2_e5ced7a0.jpeg"
        alt="zoin logo"
        referrerPolicy="no-referrer"
        className="h-full w-full object-cover"
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).style.display = 'none';
        }}
      />
      <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-display text-sm font-extrabold tracking-tight text-white">
        z
      </span>
    </div>
  );
};

export const ProductMotifArt: React.FC<{ motif: string; className?: string; title?: string; lowData?: boolean }> = ({
  motif,
  className = '',
  title,
  lowData = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const styles: Record<string, { bg: string; icon: React.ReactNode; label: string; image: string; webp: string }> = {
    powerbank: {
      bg: 'from-amber-500/20 via-zinc-900 to-zinc-950',
      icon: <BatteryCharging className="h-7 w-7 text-amber-300" />,
      label: 'Solar Power',
      image: dropPowerbankJpg,
      webp: dropPowerbankWebp,
    },
    hamper: {
      bg: 'from-emerald-500/20 via-zinc-900 to-zinc-950',
      icon: <ShoppingBag className="h-7 w-7 text-emerald-300" />,
      label: 'Pantry Hamper',
      image: dropHamperJpg,
      webp: dropHamperWebp,
    },
    earbuds: {
      bg: 'from-slate-500/25 via-zinc-900 to-zinc-950',
      icon: <Headphones className="h-7 w-7 text-slate-200" />,
      label: 'Audio Gear',
      image: dropSmartphoneJpg,
      webp: dropSmartphoneWebp,
    },
    smartphone: {
      bg: 'from-orange-500/20 via-zinc-900 to-zinc-950',
      icon: <Smartphone className="h-7 w-7 text-orange-200" />,
      label: 'Mobile Tech',
      image: dropSmartphoneJpg,
      webp: dropSmartphoneWebp,
    },
  };

  const chosen = styles[motif] || styles.smartphone;
  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br ${chosen.bg} border border-white/10 ${className}`}
    >
      {!lowData && !imgFailed ? (
        <>
          <picture className="h-full w-full">
            <source srcSet={chosen.webp} type="image/webp" />
            <img
              src={chosen.image}
              alt={title || chosen.label}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-105"
            />
          </picture>
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/15" />
        </>
      ) : (
        <div className="flex flex-col items-center gap-1.5">
          {chosen.icon}
          <span className="text-[11px] font-medium text-white/75">{chosen.label}</span>
        </div>
      )}
    </div>
  );
};

export const TrackCoverArt: React.FC<{ accent: string; title: string; coverImageUrl?: string | null }> = ({
  accent,
  title,
  coverImageUrl,
}) => {
  return (
    <div
      className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15"
      style={{
        background: `radial-gradient(circle at 30% 30%, ${accent}55, rgba(16, 16, 22, 0.95))`,
      }}
      aria-label={title}
    >
      {coverImageUrl ? (
        <img
          src={coverImageUrl}
          alt={title}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
      ) : (
        <Disc3 className="h-6 w-6 text-white/90" />
      )}
    </div>
  );
};
