import React, { useRef, useState } from 'react';
import { BRAND_ASSETS } from '../data/initialData';
import { AppLanguage, StoreProfile, ViewRoute } from '../types';
import { getLanguageOption, getUI, LANGUAGE_OPTIONS } from '../utils/i18n';
import { SpeechSpeed, VoiceMatchStatus } from '../utils/speechEngine';
import { resolveProfileAvatar } from '../utils/profileStorage';
import { ProductImage } from './ProductImage';

interface TopBarProps {
  currentView: ViewRoute;
  onNavigate: (view: ViewRoute) => void;
  onBack: () => void;
  language: AppLanguage;
  onSelectLanguage: (lang: AppLanguage) => void;
  profile: StoreProfile;
  onUpdateProfile: (profile: StoreProfile) => void;
  storeOpen: boolean;
  onToggleStoreOpen: () => void;
  speakerEnabled: boolean;
  onToggleSpeaker: () => void;
  speechSpeed: SpeechSpeed;
  onChangeSpeechSpeed: (speed: SpeechSpeed) => void;
  voiceStatus: VoiceMatchStatus;
  onResetDemo: () => void;
  onShowToast?: (text: string, variant?: 'default' | 'error' | 'success') => void;
}

function resizeImageFileToDataUrl(file: File, maxSize = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.type && !file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const tryEncode = (targetMax: number, quality: number): string | null => {
          const canvas = document.createElement('canvas');
          const scale = Math.min(targetMax / img.width, targetMax / img.height, 1);
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return null;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          return canvas.toDataURL('image/jpeg', quality);
        };

        let encoded = tryEncode(maxSize, 0.82);
        if (!encoded) {
          reject(new Error('Could not process image in this browser'));
          return;
        }
        if (encoded.length > 140_000) {
          encoded = tryEncode(maxSize, 0.68) ?? encoded;
        }
        if (encoded.length > 140_000) {
          encoded = tryEncode(192, 0.54) ?? encoded;
        }
        resolve(encoded);
      };
      img.onerror = () => reject(new Error('Invalid or unsupported image file'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('Failed to read selected image'));
    reader.readAsDataURL(file);
  });
}

export const TopBar: React.FC<TopBarProps> = ({
  currentView,
  onNavigate,
  onBack,
  language,
  onSelectLanguage,
  profile,
  onUpdateProfile,
  storeOpen,
  onToggleStoreOpen,
  speakerEnabled,
  onToggleSpeaker,
  speechSpeed,
  onChangeSpeechSpeed,
  voiceStatus,
  onResetDemo,
  onShowToast,
}) => {
  const [profileOpen, setProfileOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [draft, setDraft] = useState<StoreProfile>(profile);
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isStackView = currentView === 'receipt' || currentView === 'voice';
  const activeLangOpt = getLanguageOption(language);
  const ui = getUI(language);

  const openEditProfile = () => {
    setDraft(profile);
    setPhotoError(null);
    setProfileOpen(false);
    setEditModalOpen(true);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsProcessingPhoto(true);
    setPhotoError(null);
    try {
      const dataUrl = await resizeImageFileToDataUrl(file);
      setDraft((prev) => ({ ...prev, avatar: dataUrl }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not load selected photo';
      setPhotoError(msg);
      onShowToast?.(msg, 'error');
    } finally {
      setIsProcessingPhoto(false);
      e.target.value = '';
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (isProcessingPhoto) return;
    if (!draft.ownerName.trim() || !draft.storeNameEnglish.trim()) return;
    onUpdateProfile({
      ...draft,
      ownerName: draft.ownerName.trim(),
      storeNameEnglish: draft.storeNameEnglish.trim(),
      storeNameLocal: draft.storeNameLocal.trim() || draft.storeNameEnglish.trim(),
      address: draft.address.trim(),
      phone: draft.phone.trim(),
      gstin: draft.gstin.trim(),
      fssai: draft.fssai.trim(),
      avatar: resolveProfileAvatar(draft.avatar),
    });
    setEditModalOpen(false);
  };

  return (
    <>
      <header className="no-print shrink-0 z-40 bg-[#f7f9fb]/95 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.05)] pt-safe border-b border-[#eceef0]">
        <div className="h-16 px-4 flex items-center justify-between gap-2">
          {isStackView ? (
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={onBack}
                aria-label="Go back"
                className="w-10 h-10 flex items-center justify-center rounded-full text-[#191c1e] hover:bg-[#e6e8ea] active:scale-95 transition-all cursor-pointer shrink-0"
              >
                <span className="material-symbols-outlined text-[24px]">arrow_back</span>
              </button>
              <ProductImage
                src={BRAND_ASSETS.logo}
                alt="Voice Kirana Logo"
                fallbackIcon="storefront"
                className="h-7 w-7 rounded-md"
                iconSize="text-[18px]"
              />
              <h1 className="text-[16px] font-bold text-[#191c1e] truncate">
                {currentView === 'receipt' ? ui.receiptHeaderTitle : ui.voiceAssistantHeaderTitle}
              </h1>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="flex items-center gap-2 min-w-0 text-left cursor-pointer group"
            >
              <ProductImage
                src={BRAND_ASSETS.logo}
                alt="Voice Kirana Logo"
                fallbackIcon="storefront"
                className="h-8 w-8 rounded-lg"
                iconSize="text-[20px]"
              />
              <div className="flex flex-col min-w-0 leading-tight">
                <span className="text-[14px] font-bold text-[#191c1e] truncate group-hover:text-[#a43700] transition-colors">
                  {profile.storeNameEnglish}
                </span>
                <span className="text-[11px] font-medium text-[#5a4138] truncate">
                  {profile.storeNameLocal}
                </span>
              </div>
            </button>
          )}

          <div className="flex items-center gap-1.5 flex-shrink-0 relative">
            {!isStackView && (
              <button
                type="button"
                onClick={onToggleStoreOpen}
                title={storeOpen ? ui.storeOpen : ui.storeClosed}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold tracking-wide uppercase transition-colors cursor-pointer ${
                  storeOpen
                    ? 'bg-[#95f8a7] text-[#00210a]'
                    : 'bg-[#ffdad6] text-[#93000a]'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    storeOpen ? 'bg-[#006b2f] animate-pulse' : 'bg-[#ba1a1a]'
                  }`}
                />
                <span>{storeOpen ? 'LIVE' : 'OFF'}</span>
              </button>
            )}

            {/* Speaker ON/OFF Quick Toggle */}
            <button
              type="button"
              onClick={onToggleSpeaker}
              aria-pressed={speakerEnabled}
              aria-label={speakerEnabled ? 'Speaker ON — tap to mute' : 'Speaker OFF — tap to unmute'}
              title={speakerEnabled ? 'Speaker ON' : 'Speaker OFF'}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-all active:scale-95 cursor-pointer ${
                speakerEnabled
                  ? 'bg-[#95f8a7]/70 text-[#005323] hover:bg-[#95f8a7]'
                  : 'bg-[#e6e8ea] text-[#545f73] hover:bg-[#d8dadc]'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">
                {speakerEnabled ? 'volume_up' : 'volume_off'}
              </span>
            </button>

            {/* Multi-Language with English Selector */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setLangMenuOpen((v) => !v);
                  setProfileOpen(false);
                }}
                aria-label="Select App & Voice Language"
                className="flex items-center gap-1 bg-[#d8e3fb] hover:bg-[#bcc7de]/60 text-[#111c2d] px-2.5 py-1.5 rounded-full text-[11px] font-bold active:scale-95 transition-all cursor-pointer whitespace-nowrap"
              >
                <span className="text-[#a43700]">{activeLangOpt.shortTag}</span>
                {activeLangOpt.code !== 'en' && (
                  <>
                    <span className="text-[#5a4138]/40">/</span>
                    <span>Eng</span>
                  </>
                )}
                <span className="material-symbols-outlined text-[15px] text-[#3c475a] -mr-0.5">
                  expand_more
                </span>
              </button>

              {langMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setLangMenuOpen(false)}
                  />
                  <div className="absolute right-0 top-10 z-50 w-56 bg-white rounded-2xl shadow-xl border border-[#e0e3e5] p-2 flex flex-col gap-1">
                    <div className="px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#5a4138]">
                      Select Language + English
                    </div>
                    {LANGUAGE_OPTIONS.map((opt) => {
                      const active = opt.code === language;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          onClick={() => {
                            onSelectLanguage(opt.code);
                            setLangMenuOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#ffdbcf]/70 text-[#380d00] font-bold'
                              : 'text-[#191c1e] hover:bg-[#f2f4f6]'
                          }`}
                        >
                          <span>{opt.labelWithEnglish}</span>
                          {active && (
                            <span className="material-symbols-outlined text-[17px] text-[#a43700]">
                              check_circle
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {/* User Profile Avatar & Menu */}
            <button
              type="button"
              onClick={() => {
                setProfileOpen((v) => !v);
                setLangMenuOpen(false);
              }}
              aria-label="Store profile menu"
              className="w-8 h-8 rounded-full overflow-hidden shadow-sm ring-2 ring-[#a43700]/20 cursor-pointer active:scale-95 transition-transform"
            >
              <ProductImage
                src={resolveProfileAvatar(profile.avatar)}
                alt={`${profile.ownerName} Profile`}
                fallbackIcon="person"
                className="w-full h-full rounded-full"
                iconSize="text-[18px]"
              />
            </button>

            {profileOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setProfileOpen(false)}
                />
                <div className="absolute right-0 top-11 z-50 w-64 bg-white rounded-2xl shadow-xl border border-[#e0e3e5] p-3.5 flex flex-col gap-2">
                  <div className="flex items-center gap-2.5 pb-2.5 border-b border-[#eceef0]">
                    <ProductImage
                      src={resolveProfileAvatar(profile.avatar)}
                      alt={profile.ownerName}
                      fallbackIcon="person"
                      className="w-11 h-11 rounded-full shrink-0"
                      iconSize="text-[20px]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-[#191c1e] truncate">
                        {profile.ownerName}
                      </div>
                      <div className="text-[11px] font-semibold text-[#a43700] truncate">
                        {profile.storeNameEnglish}
                      </div>
                      <div className="text-[11px] text-[#5a4138] truncate">{profile.address}</div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={openEditProfile}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#a43700] hover:bg-[#cd4700] text-xs font-bold text-white shadow-xs cursor-pointer"
                  >
                    <span className="truncate">{ui.editProfileLabel}</span>
                    <span className="material-symbols-outlined text-[18px]">edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onToggleStoreOpen();
                      setProfileOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[#f2f4f6] hover:bg-[#e6e8ea] text-xs font-semibold text-[#191c1e] cursor-pointer"
                  >
                    <span>{storeOpen ? ui.storeOpen : ui.storeClosed}</span>
                    <span className="material-symbols-outlined text-[18px] text-[#006b2f]">
                      {storeOpen ? 'toggle_on' : 'toggle_off'}
                    </span>
                  </button>

                  <div className="px-3 py-2 rounded-xl bg-[#f2f4f6] flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#5a4138]">Voice Speed</span>
                      <div className="inline-flex items-center bg-white rounded-lg p-0.5 border border-[#e0e3e5]">
                        <button
                          type="button"
                          onClick={() => onChangeSpeechSpeed('slow')}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                            speechSpeed === 'slow'
                              ? 'bg-[#a43700] text-white'
                              : 'text-[#545f73]'
                          }`}
                        >
                          Slow
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeSpeechSpeed('normal')}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                            speechSpeed === 'normal'
                              ? 'bg-[#2d3133] text-white'
                              : 'text-[#545f73]'
                          }`}
                        >
                          Normal
                        </button>
                      </div>
                    </div>
                    <span className="text-[10px] text-[#545f73] truncate">
                      {voiceStatus.supported
                        ? `TTS: ${voiceStatus.voiceName}`
                        : 'TTS unavailable (text mode)'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('voice');
                      setProfileOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[#ffdbcf]/50 hover:bg-[#ffdbcf] text-xs font-semibold text-[#380d00] cursor-pointer"
                  >
                    <span>Voice Assistant</span>
                    <span className="material-symbols-outlined text-[18px] text-[#a43700]">mic</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onResetDemo();
                      setProfileOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[#f2f4f6] hover:bg-[#ffdad6]/50 text-xs font-semibold text-[#ba1a1a] cursor-pointer"
                  >
                    <span>Reset Store Data</span>
                    <span className="material-symbols-outlined text-[18px]">restart_alt</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Edit User & Store Profile Bottom Sheet Modal */}
      {editModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#2d3133]/60 backdrop-blur-sm flex items-end justify-center p-0 sm:pb-6">
          <form
            onSubmit={handleSaveProfile}
            className="bg-white w-full max-w-[430px] rounded-t-3xl sm:rounded-3xl p-5 flex flex-col gap-3 shadow-2xl max-h-[88vh] overflow-y-auto"
          >
            <div className="w-12 h-1.5 bg-[#e0e3e5] rounded-full mx-auto" />
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-[18px] font-bold text-[#191c1e]">
                  Edit User &amp; Store Profile
                </h3>
                <p className="text-xs text-[#5a4138]">
                  Updates header, dashboard &amp; printed bill receipts
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="w-9 h-9 rounded-full bg-[#f2f4f6] flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {/* Avatar Picker */}
            <div className="flex items-center gap-3 p-3 rounded-2xl bg-[#f2f4f6]">
              <ProductImage
                src={resolveProfileAvatar(draft.avatar)}
                alt="Store Owner Preview"
                fallbackIcon="person"
                className="w-14 h-14 rounded-full ring-2 ring-[#a43700]/20 shrink-0"
                iconSize="text-[28px]"
              />
              <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={isProcessingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-[#a43700] disabled:opacity-60 text-white text-xs font-bold cursor-pointer flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined text-[15px]">photo_camera</span>
                    <span>{isProcessingPhoto ? 'Loading...' : 'Change Photo'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isProcessingPhoto}
                    onClick={() => {
                      setPhotoError(null);
                      setDraft((p) => ({ ...p, avatar: BRAND_ASSETS.ownerPortrait }));
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white text-[#5a4138] text-xs font-semibold border border-[#e0e3e5] cursor-pointer"
                  >
                    Default
                  </button>
                </div>
                {photoError && (
                  <p className="text-[11px] font-semibold text-[#ba1a1a]">{photoError}</p>
                )}
              </div>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-[#5a4138]">Owner Name (Your Name)</span>
              <input
                type="text"
                value={draft.ownerName}
                onChange={(e) => setDraft({ ...draft, ownerName: e.target.value })}
                placeholder="e.g. Shashidhara"
                className="px-3.5 py-2.5 rounded-xl border border-[#e0e3e5] text-sm font-semibold text-[#191c1e] focus:outline-none focus:border-[#a43700]"
                required
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#5a4138]">Store Name (English)</span>
                <input
                  type="text"
                  value={draft.storeNameEnglish}
                  onChange={(e) => setDraft({ ...draft, storeNameEnglish: e.target.value })}
                  placeholder="My Grocery Store"
                  className="px-3 py-2.5 rounded-xl border border-[#e0e3e5] text-sm font-semibold text-[#191c1e] focus:outline-none focus:border-[#a43700]"
                  required
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#5a4138]">Store Name (Local)</span>
                <input
                  type="text"
                  value={draft.storeNameLocal}
                  onChange={(e) => setDraft({ ...draft, storeNameLocal: e.target.value })}
                  placeholder="ನಮ್ಮ ಕಿರಾಣಿ ಅಂಗಡಿ"
                  className="px-3 py-2.5 rounded-xl border border-[#e0e3e5] text-sm font-semibold text-[#191c1e] focus:outline-none focus:border-[#a43700]"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-[#5a4138]">Shop Address</span>
              <input
                type="text"
                value={draft.address}
                onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                placeholder="MG Road, Bengaluru"
                className="px-3.5 py-2.5 rounded-xl border border-[#e0e3e5] text-sm text-[#191c1e] focus:outline-none focus:border-[#a43700]"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-[#5a4138]">Phone Number</span>
              <input
                type="tel"
                value={draft.phone}
                onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                placeholder="+91 98450 12345"
                className="px-3.5 py-2.5 rounded-xl border border-[#e0e3e5] text-sm text-[#191c1e] focus:outline-none focus:border-[#a43700]"
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#5a4138]">GSTIN (Optional)</span>
                <input
                  type="text"
                  value={draft.gstin}
                  onChange={(e) => setDraft({ ...draft, gstin: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-[#e0e3e5] text-xs font-mono text-[#191c1e] focus:outline-none focus:border-[#a43700]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#5a4138]">FSSAI (Optional)</span>
                <input
                  type="text"
                  value={draft.fssai}
                  onChange={(e) => setDraft({ ...draft, fssai: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-[#e0e3e5] text-xs font-mono text-[#191c1e] focus:outline-none focus:border-[#a43700]"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="h-12 rounded-xl bg-[#e6e8ea] text-[#191c1e] font-bold text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isProcessingPhoto}
                className="h-12 rounded-xl bg-[#006b2f] hover:bg-[#1e8642] disabled:opacity-60 text-white font-bold text-sm cursor-pointer"
              >
                {isProcessingPhoto ? 'Processing photo...' : 'Save Profile'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
