'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { X, Sparkles, Save, Download, RefreshCw, AlertCircle, ImagePlus, Trash2, Globe, Lock, UserCircle, Coins } from 'lucide-react';
import { Template, AspectRatio, ImageSize, User } from '@/types';
import { generateImageAction } from '@/app/actions';
import { IMAGE_ASPECT_RATIOS, IMAGE_SIZES, PERSONAL_IMAGE_MODELS, type ImageProvider, type ImageSource } from '@/utils/image-options';
import { IMAGE_CREDITS } from '@/utils/image-credits';
import { openAIImageSize } from '@/utils/openai-image-sizes';
import GalleryImage from '@/components/GalleryImage';

interface GeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTemplate?: Template | null;
  onSaveTemplate: (t: Template) => Promise<void>;
  user: User | null;
  personalProviders: ImageProvider[];
  showMembershipPreview?: boolean;
  setUser: (u: User) => void;
  onLoginRequest: () => void;
}

const GeneratorModal: React.FC<GeneratorModalProps> = ({
  isOpen,
  onClose,
  initialTemplate,
  onSaveTemplate,
  user,
  personalProviders,
  showMembershipPreview,
  setUser,
  onLoginRequest
}) => {
  // 翻译
  const t = useTranslations('generator');
  const tCommon = useTranslations('common');
  const tSave = useTranslations('save');
  const tExit = useTranslations('exitConfirm');
  const tImageErrors = useTranslations('imageErrors');
  const tApi = useTranslations('personalApi');
  const locale = useLocale();
  const membership = useTranslations('membership');

  const [prompt, setPrompt] = useState('');
  const [source, setSource] = useState<ImageSource>('site');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("1:1");
  const [imageSize, setImageSize] = useState<ImageSize>("1K");
  const [imageCount, setImageCount] = useState<number>(1);
  const [referenceImages, setReferenceImages] = useState<string[]>([]);
  
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  
  const [generatedImages, setGeneratedImages] = useState<string[]>([]);

  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showRefInput, setShowRefInput] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  
  const [isSaveMode, setIsSaveMode] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [isPublished, setIsPublished] = useState(true);
  const [mobileView, setMobileView] = useState<'controls' | 'preview'>('controls');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const cost = IMAGE_CREDITS[imageSize] * imageCount;
  const usingSite = source === 'site';
  const usesSiteCredits = usingSite && user?.role !== 'admin';
  const insufficientCredits = usesSiteCredits && user != null && user.credits < cost;
  const missingPersonalKey = source !== 'site' && !personalProviders.includes(source);

  useEffect(() => {
    if (isOpen) {
      if (initialTemplate) {
        setPrompt(initialTemplate.prompt);
        setAspectRatio(initialTemplate.aspectRatio);
        setGeneratedImage(initialTemplate.imageUrl || null);
        setGeneratedImages([]);
        setReferenceImages(
          initialTemplate.referenceImages && initialTemplate.referenceImages.length > 0
            ? initialTemplate.referenceImages
            : initialTemplate.referenceImage
              ? [initialTemplate.referenceImage]
              : []
        );
        setNewTitle(initialTemplate.title + " (Remix)");
        setShowRefInput(!!(initialTemplate.referenceImage || (initialTemplate.referenceImages && initialTemplate.referenceImages.length > 0)));
        setMobileView('controls');
      } else {
        setPrompt('');
        setAspectRatio("1:1");
        setGeneratedImage(null);
        setGeneratedImages([]);
        setReferenceImages([]);
        setImageCount(1);
        setNewTitle('');
        setShowRefInput(false);
        setMobileView('controls');
      }
      setIsSaveMode(false);
      setError(null);
      setShowExitConfirm(false);
      setIsPublished(true);
    }
  }, [isOpen, initialTemplate]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const filePromises = Array.from(files).map(file => {
      return new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => {
           resolve(reader.result as string);
        };
        reader.readAsDataURL(file);
      });
    });

    const results = await Promise.all(filePromises);
    setReferenceImages(prev => [...prev, ...results]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeReferenceImage = (index: number) => {
    setReferenceImages(prev => prev.filter((_, i) => i !== index));
  };

  const handleGenerate = async () => {
    if (!prompt.trim()) return;
    
    if (!user) {
        onLoginRequest();
        return;
    }

    if (insufficientCredits) {
        setError(t('insufficientCredits'));
        return;
    }

    setIsGenerating(true);
    setError(null);
    try {
      // Call Server Action
      const result = await generateImageAction({
        prompt,
        aspectRatio,
        imageSize,
        imageCount,
        source,
        referenceImages: referenceImages.length > 0 ? referenceImages : undefined
      });

      if (!result.success || !result.images?.length) {
        const personalErrors = {
          invalidKey: tApi('invalidKey'),
          permission: tApi('permission'),
          modelUnavailable: tApi('modelUnavailable'),
        };
        const code = result.errorCode;
        const hint = !usingSite && code ? personalErrors[code as keyof typeof personalErrors] : undefined;
        throw new Error(hint || (code ? tImageErrors(code) : result.error || tImageErrors('generationFailed')));
      }

      const urls = result.images.map(image => image.url);
      setGeneratedImages(urls);
      setGeneratedImage(urls[0]);

      setIsSaveMode(false);
      
      // Update local user state from server response to reflect deducted credit immediately
      if (typeof result.remainingCredits === 'number') {
        setUser({ ...user, credits: result.remainingCredits });
      }

    } catch (err: any) {
      setError(err.message || "Failed to generate image.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!generatedImage || !newTitle.trim() || !user || isSaving) return;
    
    const newTemplate: Template = {
      id: Date.now().toString(), // Temp ID, server assigns real one
      title: newTitle,
      prompt,
      aspectRatio,
      imageUrl: generatedImage,
      referenceImage: referenceImages.length > 0 ? referenceImages[0] : undefined,
      referenceImages: referenceImages.length > 0 ? referenceImages : undefined,
      author: user.name,
      ownerId: user.id,
      isPublished: isPublished
    };
    
    setIsSaving(true);
    setError(null);
    try {
      await onSaveTemplate(newTemplate);
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : tCommon('saveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  const downloadImage = async (imgSrc?: string) => {
    const targetImage = imgSrc || generatedImage;
    if (!targetImage) return;
    try {
      const response = await fetch(targetImage);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png';
      link.download = 'nano-banana-' + Date.now() + '.' + extension;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error("Download failed", e);
    }
  };

  const handleCloseRequest = () => {
    if (isSaving) return;
    const isDirty = (prompt.trim().length > 0 && prompt !== initialTemplate?.prompt) || (generatedImage && !initialTemplate);
    if (isDirty && !showExitConfirm) {
      setShowExitConfirm(true);
    } else {
      onClose();
    }
  };

  const showSaveButton = generatedImage && !isSaveMode && user && generatedImage !== initialTemplate?.imageUrl;

  // Reset mobile view when generating
  useEffect(() => {
    if (generatedImages.length > 0) {
      setMobileView('preview');
    }
  }, [generatedImages]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <div 
        className="absolute inset-0 bg-black/80 backdrop-blur-sm transition-opacity" 
        onClick={handleCloseRequest}
      />
      
      <div className="relative w-full max-w-6xl bg-[#0f0f0f] border border-neutral-800 rounded-3xl shadow-2xl flex flex-col md:flex-row overflow-hidden max-h-[90vh]">

        {/* Mobile View Toggle */}
        <div className="md:hidden flex border-b border-neutral-800 bg-neutral-900/50">
          <button
            onClick={() => setMobileView('controls')}
            className={`flex-1 py-3 text-sm font-medium transition-colors ${
              mobileView === 'controls'
                ? 'text-white border-b-2 border-white bg-neutral-900'
                : 'text-neutral-500 hover:text-neutral-300'
            }`}
          >
            {t('parameters')}
          </button>
          <button
            onClick={() => setMobileView('preview')}
            className={`flex-1 py-3 text-sm font-medium transition-colors relative ${
              mobileView === 'preview'
                ? 'text-white border-b-2 border-white bg-neutral-900'
                : 'text-neutral-500 hover:text-neutral-300'
            }`}
          >
            {t('preview')}
            {generatedImages.length > 0 && (
              <span className="absolute top-2 right-2 w-2 h-2 bg-green-500 rounded-full"></span>
            )}
          </button>
        </div>

        {showExitConfirm && (
          <div className="absolute inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-6">
            <div className="bg-neutral-900 border border-neutral-700 rounded-2xl p-6 max-w-sm w-full shadow-2xl animate-in zoom-in-95 duration-200">
              <h3 className="text-xl font-bold text-white mb-2">{tExit('title')}</h3>
              <p className="text-neutral-400 text-sm mb-6">
                {tExit('description')}
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setShowExitConfirm(false)}
                  className="flex-1 px-4 py-2 rounded-lg bg-neutral-800 text-white hover:bg-neutral-700 transition-colors font-medium text-sm"
                >
                  {tExit('keepEditing')}
                </button>
                <button
                  onClick={onClose}
                  className="flex-1 px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 transition-colors font-medium text-sm"
                >
                  {tExit('discardExit')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Left: Controls */}
        <div className={`w-full md:w-1/3 p-6 flex flex-col border-r border-neutral-800 overflow-y-auto custom-scrollbar bg-[#0f0f0f] ${mobileView === 'controls' ? 'md:flex flex' : 'hidden md:flex'}`}>
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold text-white tracking-tight">{t('title')}</h2>
            <button onClick={handleCloseRequest} className="p-2 hover:bg-neutral-800 rounded-full text-neutral-400 hover:text-white transition-colors">
              <X size={20} />
            </button>
          </div>

          <div className="space-y-6 flex-1">
            <div>
              <label className="block text-xs font-medium text-neutral-400 uppercase tracking-wider mb-2">{t('prompt')}</label>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={t('promptPlaceholder')}
                className="w-full h-32 bg-neutral-900 border border-neutral-800 rounded-xl p-4 text-white placeholder-neutral-600 focus:outline-none focus:ring-1 focus:ring-white/20 resize-none text-sm leading-relaxed"
              />
            </div>

            <div>
               <div className="flex items-center justify-between mb-3">
                 <label className="text-xs font-medium text-neutral-400 uppercase tracking-wider">{t('referenceImages')}</label>
                 <button
                   onClick={() => setShowRefInput(!showRefInput)}
                   className={`text-[10px] px-2 py-1 rounded border transition-colors ${
                     showRefInput
                       ? 'bg-yellow-400/10 text-yellow-400 border-yellow-400/30'
                       : 'bg-neutral-900 text-neutral-500 border-neutral-800 hover:text-neutral-300'
                   }`}
                 >
                   {showRefInput ? t('enabled') : t('addReferences')}
                 </button>
               </div>

               {showRefInput && (
                 <div className="animate-in fade-in slide-in-from-top-2 duration-200 space-y-3">
                   <div
                     onClick={() => fileInputRef.current?.click()}
                     className="w-full h-20 border border-dashed border-neutral-700 hover:border-neutral-500 hover:bg-neutral-900/50 rounded-xl flex items-center justify-center gap-3 cursor-pointer transition-all group"
                   >
                     <div className="p-2 bg-neutral-800 rounded-lg group-hover:scale-110 transition-transform">
                       <ImagePlus size={16} className="text-neutral-400" />
                     </div>
                     <span className="text-xs text-neutral-500 group-hover:text-neutral-300">{t('addImages')}</span>
                   </div>
                   
                   {referenceImages.length > 0 && (
                     <div className="grid grid-cols-3 gap-2">
                       {referenceImages.map((img, idx) => (
                         <div key={idx} className="relative aspect-square bg-neutral-900 rounded-lg border border-neutral-800 overflow-hidden group">
                           <img 
                             src={img} 
                             alt={`Ref ${idx}`} 
                             className="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity"
                           />
                           <button 
                             onClick={() => removeReferenceImage(idx)}
                             className="absolute top-1 right-1 p-1 bg-black/50 hover:bg-red-500/80 text-white rounded-md backdrop-blur-sm transition-colors opacity-0 group-hover:opacity-100"
                           >
                             <Trash2 size={12} />
                           </button>
                         </div>
                       ))}
                     </div>
                   )}
                   
                   <input 
                     type="file" 
                     ref={fileInputRef} 
                     onChange={handleFileChange} 
                     accept="image/*" 
                     multiple
                     className="hidden" 
                   />
                 </div>
               )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-neutral-400 uppercase tracking-wider mb-2">{t('ratio')}</label>
                <div className="grid grid-cols-3 gap-2">
                  {IMAGE_ASPECT_RATIOS.map((ratio) => (
                    <button
                      key={ratio}
                      onClick={() => setAspectRatio(ratio)}
                      className={`px-1 py-2 text-xs rounded-lg border transition-all ${
                        aspectRatio === ratio
                          ? 'bg-neutral-100 text-black border-neutral-100 font-bold'
                          : 'bg-neutral-900 text-neutral-400 border-neutral-800 hover:border-neutral-600'
                      }`}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>
              </div>
               <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-400 uppercase tracking-wider mb-2">{t('quality')}</label>
                  <select
                    value={imageSize}
                    onChange={(e) => setImageSize(e.target.value as ImageSize)}
                    className="w-full bg-neutral-900 border border-neutral-800 rounded-lg p-2 text-sm text-white focus:outline-none"
                  >
                    {IMAGE_SIZES.map((size, index) => (
                      <option value={size} key={size}>
                        {source === 'openai'
                          ? openAIImageSize(size, aspectRatio).replace('x', ' × ')
                          : t(['standard', 'high', 'ultra'][index]) + ' (' + size + ')'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-400 uppercase tracking-wider mb-2">{t('count')}</label>
                  <div className="flex gap-2">
                    {[1, 2, 3].map((num) => (
                      <button
                        key={num}
                        onClick={() => setImageCount(num)}
                        className={`flex-1 py-2 text-xs rounded-lg border transition-all ${
                          imageCount === num
                            ? 'bg-neutral-100 text-black border-neutral-100 font-bold'
                            : 'bg-neutral-900 text-neutral-400 border-neutral-800 hover:border-neutral-600'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {error && !isSaveMode && (
              <div className="bg-red-900/20 border border-red-900/50 p-4 rounded-xl flex gap-3 text-red-200 text-sm items-start">
                <AlertCircle size={16} className="mt-0.5 shrink-0" />
                <p>{error}</p>
              </div>
            )}
            
            {user && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="image-api-source" className="text-sm font-medium text-neutral-300">{tApi('apiSource')}</label>
                  <Link href={'/' + locale + '/settings/api'} target="_blank" rel="noreferrer" className="text-xs text-yellow-300 underline-offset-4 hover:underline">{tApi('title')}</Link>
                </div>
                <select id="image-api-source" value={source} disabled={isGenerating}
                  onChange={e => { setSource(e.target.value as ImageSource); setError(null); }}
                  className="w-full rounded-lg border border-neutral-800 bg-neutral-900 p-2.5 text-sm text-white focus:border-yellow-400 focus:outline-none">
                  <option value="site">{tApi('site')}</option>
                  {(Object.keys(PERSONAL_IMAGE_MODELS) as ImageProvider[]).map(provider => {
                    const configured = personalProviders.includes(provider);
                    return (
                      <option key={provider} value={provider} disabled={!configured}>
                        {tApi(provider) + (configured ? '' : ' · ' + tApi('unconfigured'))}
                      </option>
                    );
                  })}
                </select>
                {!usingSite && <p className="text-xs text-neutral-400">{tApi('personalBilling')}</p>}
              </div>
            )}

            {user && usingSite && (
                <div className={`p-4 rounded-xl flex items-center justify-between text-sm ${
                    insufficientCredits ? 'bg-red-900/10 border border-red-900/30' : 'bg-neutral-900/50 border border-neutral-800'
                }`}>
                    <span className="text-neutral-400">{t('availableCredits')}</span>
                    <div className="flex items-center gap-2">
                        <Coins size={14} className={user.credits >= cost || user.role === 'admin' ? "text-yellow-400 fill-yellow-400" : "text-red-400"} />
                        <span className={`font-bold ${user.credits >= cost || user.role === 'admin' ? "text-white" : "text-red-400"}`}>{user.role === 'admin' ? '∞' : user.credits}</span>
                    </div>
                </div>
            )}
          </div>

          <div className="mt-6 pt-6 border-t border-neutral-800 space-y-3">
            {usesSiteCredits && <p className="text-xs text-neutral-400">{t('creditEstimate', { credits: cost })}</p>}
            {!user ? (
                 <button
                    onClick={onLoginRequest}
                    className="w-full py-3.5 rounded-xl flex items-center justify-center gap-2 font-semibold text-sm bg-yellow-400 text-black hover:bg-yellow-300 transition-all"
                >
                    <UserCircle size={18} />
                    {t('loginToGenerate')}
                </button>
            ) : (
                <button
                onClick={handleGenerate}
                disabled={isGenerating || !prompt.trim() || insufficientCredits || missingPersonalKey}
                className={`w-full py-3.5 rounded-xl flex items-center justify-center gap-2 font-semibold text-sm transition-all ${
                    isGenerating || !prompt.trim() || insufficientCredits || missingPersonalKey
                    ? 'bg-neutral-800 text-neutral-500 cursor-not-allowed'
                    : 'bg-white text-black hover:bg-neutral-200 shadow-[0_0_20px_rgba(255,255,255,0.1)] hover:shadow-[0_0_30px_rgba(255,255,255,0.2)]'
                }`}
                >
                {isGenerating ? (
                    <>
                    <RefreshCw className="animate-spin" size={18} />
                    {t('generating')}
                    </>
                ) : insufficientCredits ? (
                    <>
                    <Lock size={18} />
                    {t('insufficientCredits')}
                    </>
                ) : (
                    <>
                    <Sparkles size={18} />
                    {t('generate')}
                    </>
                )}
                </button>
            )}

            {showMembershipPreview && insufficientCredits && (
              <Link href={'/' + locale + '/membership?from=credits'} className="block text-center text-sm text-yellow-200 underline-offset-4 hover:underline">
                {membership('creditsLink')}
              </Link>
            )}

            {showSaveButton && (
                <button
                    onClick={() => setIsSaveMode(true)}
                    className="w-full py-3.5 rounded-xl flex items-center justify-center gap-2 font-semibold text-sm bg-neutral-800 text-white hover:bg-neutral-700 border border-neutral-700 hover:border-neutral-600 transition-all"
                >
                    <Save size={18} />
                    {initialTemplate ? t('publishRemix') : t('saveTemplate')}
                </button>
            )}
          </div>
        </div>

        {/* Right: Preview */}
        <div className={`w-full md:w-2/3 bg-neutral-950 flex flex-col items-center justify-center p-8 relative ${mobileView === 'preview' ? 'md:flex flex' : 'hidden md:flex'}`}>
          <div className="absolute inset-0 opacity-10 pointer-events-none" 
               style={{ backgroundImage: 'radial-gradient(#333 1px, transparent 1px)', backgroundSize: '24px 24px' }}>
          </div>

          {generatedImage ? (
             <div className={`grid gap-4 w-full h-full overflow-y-auto p-4 custom-scrollbar ${
                generatedImages.length <= 1 ? 'place-items-center' :
                generatedImages.length === 2 ? 'grid-cols-2' : 
                'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
             }`}>
               {(generatedImages.length ? generatedImages : [generatedImage]).map((img, idx) => (
                 <div key={idx} className={`relative group shadow-2xl rounded-lg overflow-hidden flex items-center justify-center ${generatedImages.length <= 1 ? 'max-h-[60vh] md:max-h-[75vh]' : 'aspect-square'}`}>
                    <GalleryImage
                      src={img}
                      width={960} height={960}
                      sizes={generatedImages.length <= 1 ? '(max-width: 768px) 100vw, 65vw' : '(max-width: 768px) 50vw, 33vw'}
                      alt={`Generated Result ${idx + 1}`}
                      className={`${generatedImages.length <= 1 ? 'max-h-[60vh] md:max-h-[75vh] w-auto h-auto' : 'w-full h-full object-cover'} max-w-full object-contain rounded-lg border border-neutral-800 shadow-2xl cursor-pointer`}
                      onClick={() => {
                          setGeneratedImage(img);
                      }}
                    />
                    <div className="absolute top-4 right-4 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity z-10">
                        <button 
                          onClick={(e) => {
                              e.stopPropagation();
                              downloadImage(img);
                          }}
                          className="p-2 bg-black/50 hover:bg-black/80 text-white rounded-lg backdrop-blur-sm transition-colors"
                          title="Download"
                        >
                          <Download size={20} />
                        </button>
                    </div>
                    {/* Selection Indicator if multiple */}
                    {generatedImages.length > 1 && generatedImage === img && (
                        <div className="absolute top-4 left-4 bg-green-500 text-white text-[10px] font-bold px-2 py-1 rounded shadow-lg pointer-events-none">
                            {t('selected')}
                        </div>
                    )}
                 </div>
               ))}

               {/* Mobile: Back to Parameters Button */}
               {generatedImages.length > 0 && (
                 <button
                   onClick={() => setMobileView('controls')}
                   className="md:hidden fixed bottom-6 left-1/2 -translate-x-1/2 z-30 px-6 py-3 bg-black/80 backdrop-blur-md text-white text-sm font-medium rounded-full border border-neutral-700 shadow-2xl flex items-center gap-2 hover:bg-black/90 transition-colors"
                 >
                   <Sparkles size={16} />
                   {t('editParameters')}
                 </button>
               )}
             </div>
          ) : (
            <div className="text-center text-neutral-500 flex flex-col items-center gap-4">
              <div className="w-24 h-24 rounded-2xl bg-neutral-900 border border-neutral-800 flex items-center justify-center">
                 <Sparkles size={32} className="text-neutral-700" />
              </div>
              <p className="text-sm font-light">{t('previewPlaceholder')}</p>
            </div>
          )}

          {isSaveMode && generatedImage && (
             <div className="absolute inset-0 z-20 bg-black/60 backdrop-blur-sm flex items-center justify-center p-6">
                <div className="bg-[#0f0f0f] border border-neutral-700 p-6 rounded-2xl shadow-2xl w-full max-w-md animate-in slide-in-from-bottom-5 fade-in">
                    <h3 className="text-white text-lg font-medium mb-1">{tSave('title')}</h3>
                    <p className="text-neutral-400 text-sm mb-4">{tSave('description')}</p>

                    <input
                        type="text"
                        placeholder={tSave('titlePlaceholder')}
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        className="w-full bg-neutral-800 border border-neutral-700 rounded-xl p-3 text-white text-sm focus:outline-none focus:border-white/30 mb-6"
                        autoFocus
                    />

                    <div className="mb-6 bg-neutral-900 rounded-xl p-3 border border-neutral-800 flex items-center justify-between cursor-pointer" onClick={() => setIsPublished(!isPublished)}>
                      <div className="flex items-center gap-3">
                        <div className={`p-2 rounded-lg ${isPublished ? 'bg-green-900/30 text-green-400' : 'bg-neutral-800 text-neutral-500'}`}>
                           {isPublished ? <Globe size={18} /> : <Lock size={18} />}
                        </div>
                        <div className="text-left">
                          <p className="text-sm text-white font-medium">{isPublished ? tSave('publicTemplate') : tSave('privateDraft')}</p>
                          <p className="text-xs text-neutral-500">{isPublished ? tSave('publicDesc') : tSave('privateDesc')}</p>
                        </div>
                      </div>
                      <div className={`w-10 h-5 rounded-full relative transition-colors ${isPublished ? 'bg-green-500' : 'bg-neutral-700'}`}>
                        <div className={`absolute top-1 w-3 h-3 rounded-full bg-white transition-all ${isPublished ? 'left-6' : 'left-1'}`}></div>
                      </div>
                    </div>

                    {error && <p role="alert" className="mb-3 text-sm text-red-300">{error}</p>}
                    <div className="flex gap-3">
                        <button
                            onClick={() => setIsSaveMode(false)}
                            disabled={isSaving}
                            className="flex-1 py-3 text-sm text-neutral-400 hover:text-white transition-colors hover:bg-neutral-800 rounded-xl"
                        >
                            {tCommon('cancel')}
                        </button>
                        <button
                            onClick={handleSave}
                            disabled={isSaving || !newTitle.trim()}
                            className="flex-1 py-3 bg-white text-black text-sm font-bold rounded-xl hover:bg-neutral-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {tSave('saveTemplate')}
                        </button>
                    </div>
                </div>
             </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default GeneratorModal;
