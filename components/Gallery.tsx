'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Plus, Zap, Image as ImageIcon, LogOut, LayoutGrid, Coins, Crown, KeyRound, Lock, Search, ShieldCheck } from 'lucide-react';
import { Template, TemplateSummary, User } from '@/types';
import TemplateCard from '@/components/TemplateCard';
import GeneratorModal from '@/components/GeneratorModal';
import RemixModal from '@/components/RemixModal';
import LoginModal from '@/components/LoginModal';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import type { ImageProvider, SiteImageOption } from '@/utils/image-options';
import { getMyImageProviders } from '@/app/[locale]/settings/api/actions';
import {
  logoutAction,
  getTemplatesAction,
  getAdvancedTemplateAction,
  getTemplateEditingAccessAction,
  saveTemplateAction,
  getMyTemplatesAction
} from '@/app/actions';

type TabData = {
  items: TemplateSummary[];
  page: number;
  hasMore: boolean;
  lastSearch: string;
  initialized: boolean;
};

const initialTabData: TabData = {
  items: [],
  page: 1,
  hasMore: true,
  lastSearch: '',
  initialized: false
};

export default function Gallery({ initialTemplates, initialUser, initialProviders, siteImageOptions, showMembershipPreview, localRemixPreview, canEditTemplates }: {
  initialTemplates: TemplateSummary[] | null;
  initialUser: User | null;
  initialProviders: ImageProvider[];
  siteImageOptions: SiteImageOption[];
  showMembershipPreview: boolean;
  localRemixPreview: boolean;
  canEditTemplates: boolean;
}) {
  // 翻译
  const t = useTranslations();
  const tHeader = useTranslations('header');
  const tHero = useTranslations('hero');
  const tSearch = useTranslations('search');
  const tTabs = useTranslations('tabs');
  const tEmpty = useTranslations('empty');
  const tFooter = useTranslations('footer');
  const tErrors = useTranslations('errors');
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();

  // Tabs Cache State
  const [tabsData, setTabsData] = useState<Record<string, TabData>>({
    gallery: initialTemplates ? { ...initialTabData, items: initialTemplates, initialized: true, hasMore: initialTemplates.length === 20 } : { ...initialTabData },
    library: { ...initialTabData },
  });

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [remixTemplate, setRemixTemplate] = useState<TemplateSummary | null>(null);
  const advancedRequest = useRef(0);
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
  const [fetchingTab, setFetchingTab] = useState<string | null>(null);
  const [failedTab, setFailedTab] = useState<string | null>(null);
  const requests = useRef({ gallery: 0, library: 0 });

  // Auth & View State
  const [user, setUser] = useState<User | null>(initialUser);
  const [imageProviders, setImageProviders] = useState<{ userId: string; providers: ImageProvider[] } | null>(initialUser ? { userId: initialUser.id, providers: initialProviders } : null);
  const userId = user?.id;
  const [memberAccess, setMemberAccess] = useState<{ userId: string; allowed: boolean } | null>(null);
  const canOpenAdvanced = Boolean(userId && (initialUser?.id === userId ? canEditTemplates
    : memberAccess?.userId === userId && memberAccess.allowed));

  useEffect(() => {
    if (!userId || initialUser?.id === userId) return;
    let active = true;
    getTemplateEditingAccessAction().then(allowed => {
      if (active) setMemberAccess({ userId, allowed });
    }).catch(() => {});
    return () => { active = false; };
  }, [userId, initialUser?.id]);

  const personal = imageProviders && imageProviders.userId === userId ? imageProviders : null;
  const [activeTab, setActiveTab] = useState<'gallery' | 'library'>('gallery');
  const [columnCount, setColumnCount] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [loginError, setLoginError] = useState('');

  // Derived state for current view
  const currentTabState = tabsData[activeTab];
  const templates = currentTabState.items;
  // Assign columns by list index so appending a page leaves existing cards in place.
  const templateColumns = Array.from({ length: columnCount }, () => [] as TemplateSummary[]);
  templates.forEach((template, index) => templateColumns[index % columnCount].push(template));
  const hasMore = currentTabState.hasMore;
  // Show loading if we are fetching AND (it's the first load OR search changed)
  // If we are just loading more, we show the button spinner, not the main loader
  const isFirstLoad = !currentTabState.initialized || currentTabState.lastSearch !== debouncedSearchQuery;
  const isFetching = fetchingTab === activeTab;
  const showMainLoading = isFetching && isFirstLoad;

  useEffect(() => {
    function updateColumns() {
      const width = window.innerWidth;
      if (width >= 1280) setColumnCount(4);
      else if (width >= 1024) setColumnCount(3);
      else if (width >= 768) setColumnCount(2);
      else setColumnCount(1);
    }

    updateColumns();
    window.addEventListener('resize', updateColumns);
    return () => window.removeEventListener('resize', updateColumns);
  }, []);

  useEffect(() => {
    if (!userId) return;
    let request = 0;
    function refreshProviders() {
      const current = ++request;
      getMyImageProviders().then(settings => {
        if (request === current && userId) setImageProviders({ userId, ...settings });
      }).catch(() => {});
    }
    if (userId !== initialUser?.id) refreshProviders();
    window.addEventListener('focus', refreshProviders);
    return () => {
      request++;
      window.removeEventListener('focus', refreshProviders);
    };
  }, [userId, initialUser?.id]);

  // Debounce search query
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 500);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  useEffect(() => {
    const authError = searchParams.get('authError');

    if (!authError) return;

    const messageMap: Record<string, string> = {
      oauthCancelled: tErrors('oauthCancelled'),
      oauthFailed: tErrors('oauthFailed'),
      oauthProfileSyncFailed: tErrors('oauthProfileSyncFailed')
    };

    setLoginError(messageMap[authError] || tErrors('authFailed'));
    setIsLoginOpen(true);
    router.replace(pathname || `/${locale}`, { scroll: false });
  }, [locale, pathname, router, searchParams, tErrors]);

  const handleLoginSuccess = (newUser: User) => {
    setUser(newUser);
    setLoginError('');
  };

  const handleLogout = async () => {
    await logoutAction();
    requests.current.library++;
    setImageProviders(null);
    setUser(null);
    setActiveTab('gallery');
    // Reset library cache
    setTabsData(prev => ({
        ...prev,
        library: { ...initialTabData }
    }));
  };

  const loadTemplates = async (reset = false, targetTab = activeTab) => {
    if (fetchingTab === targetTab && !reset) return;

    const current = ++requests.current[targetTab];
    const page = reset ? 1 : tabsData[targetTab].page + 1;
    const size = 20;
    setFetchingTab(targetTab);
    setFailedTab(null);

    try {
      const load = targetTab === 'gallery' ? getTemplatesAction : getMyTemplatesAction;
      const items = await load(page, size, debouncedSearchQuery);
      if (requests.current[targetTab] !== current) return;
      setTabsData(prev => ({ ...prev, [targetTab]: {
        items: reset ? items : [...prev[targetTab].items, ...items],
        page,
        hasMore: items.length === size,
        lastSearch: debouncedSearchQuery,
        initialized: true,
      }}));
    } catch {
      if (requests.current[targetTab] === current) setFailedTab(targetTab);
    } finally {
      if (requests.current[targetTab] === current) setFetchingTab(tab => tab === targetTab ? null : tab);
    }
  };

  // Load templates on mount or tab change or search change
  useEffect(() => {
    const currentData = tabsData[activeTab];
    const searchChanged = currentData.lastSearch !== debouncedSearchQuery;

    // If not initialized OR search criteria changed, reload
    // Otherwise, use cache (do nothing)
    if (!currentData.initialized || searchChanged) {
        loadTemplates(true);
    }
  }, [activeTab, debouncedSearchQuery]);

  const handleOpenCreator = () => {
    setSelectedTemplate(null);
    setIsModalOpen(true);
  };

  const openAdvancedTemplate = async (template: TemplateSummary) => {
    const request = ++advancedRequest.current;
    const data = await getAdvancedTemplateAction(template.id).catch(() => null);
    if (request !== advancedRequest.current) return;
    if (!data) {
      router.push('/' + locale + '/membership?from=remix');
      return;
    }
    setSelectedTemplate(data);
    setRemixTemplate(null);
    setIsModalOpen(true);
  };

  const handleSelectTemplate = (template: TemplateSummary) => {
    advancedRequest.current++;
    setRemixTemplate(template);
  };

  const handleSaveTemplate = async (newTemplate: Template) => {
    try {
      const result = await saveTemplateAction(newTemplate);
      if (!result.success) throw new Error(tErrors('saveTemplateFailed'));
      // If user is admin, gallery might need update.
      // If user is normal, library needs update.
      // Easiest is to invalidate caches.

      setTabsData(prev => ({
          ...prev,
          library: { ...prev.library, initialized: false }, // Mark dirty
          gallery: { ...prev.gallery, initialized: false }  // Mark dirty
      }));

      if (activeTab === 'library') {
          loadTemplates(true, 'library');
      } else if (activeTab === 'gallery') {
           // If admin, it appears in gallery
           if (user?.role === 'admin') {
               loadTemplates(true, 'gallery');
           } else {
               // Switch to library to see it
               setActiveTab('library');
           }
      }
    } catch (error) {
      console.error("Failed to save template");
      throw error;
    }
  };

  return (
    <div className="min-h-screen bg-[#050505] text-white selection:bg-white/20">

      {/* Header */}
      <header className="sticky top-0 z-40 w-full border-b border-white/5 bg-[#050505]/80 backdrop-blur-md">
        <div className="container mx-auto flex h-20 items-center justify-between gap-2 px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
             <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-yellow-400 shadow-[0_0_15px_rgba(250,204,21,0.3)] sm:h-10 sm:w-10">
                <Zap className="text-black fill-current" size={20} />
             </div>
             <div className={user ? 'hidden min-w-0 md:block' : 'min-w-0'}>
                <h1 className="truncate text-sm font-bold tracking-tight sm:text-xl">{tHeader('title')} <span className="text-yellow-400">{tHeader('pro')}</span></h1>
                <p className="hidden truncate font-mono text-[10px] uppercase tracking-widest text-neutral-500 sm:block">{tHeader('subtitle')}</p>
             </div>
          </div>

          <nav className="flex shrink-0 items-center gap-2 lg:gap-4">
            {showMembershipPreview && (
              <Link href={'/' + locale + '/membership?from=gallery'} aria-label={t('membership.entry')}
                className="inline-flex items-center gap-1.5 rounded-lg p-2 text-sm font-medium text-neutral-300 transition-colors hover:text-yellow-300 focus-visible:outline focus-visible:outline-yellow-400">
                <Crown size={16} className="text-yellow-300" aria-hidden="true" />
                <span className="hidden whitespace-nowrap sm:inline">{t('membership.entry')}</span>
              </Link>
            )}
            {user ? (
              <div className="flex items-center gap-1.5 border-l border-neutral-800 pl-2 lg:gap-4 lg:pl-4">
                <Link href={'/' + locale + '/settings/api'} aria-label={t('personalApi.title')}
                  className="inline-flex items-center gap-1.5 rounded-lg p-1.5 text-neutral-400 hover:text-yellow-300 focus-visible:outline focus-visible:outline-yellow-400">
                  <KeyRound size={16} />
                  <span className="hidden text-sm lg:inline">{t('personalApi.title')}</span>
                </Link>
                <Link href={'/' + locale + '/works'} aria-label={t('remix.works')}
                  className="inline-flex items-center gap-1.5 rounded-lg p-1.5 text-sm text-neutral-400 hover:text-yellow-300 focus-visible:outline focus-visible:outline-yellow-400">
                  <ImageIcon size={16} aria-hidden="true" />
                  <span className="hidden lg:inline">{t('remix.works')}</span>
                </Link>

                {/* Credits Indicator */}
                <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border ${user.credits <= 0 && user.role !== 'admin' ? 'bg-red-900/20 border-red-800 text-red-400' : 'bg-neutral-800 border-neutral-700 text-yellow-400'}`}>
                    <Coins size={14} className={user.credits > 0 || user.role === 'admin' ? "fill-yellow-400" : ""} />
                    <span className="text-xs font-bold font-mono">
                        {user.role === 'admin' ? '∞' : user.credits}
                    </span>
                </div>

                <div className="hidden flex-col items-end lg:flex">
                   <span className="text-sm font-medium">{user.name}</span>
                   <span className="text-[10px] text-neutral-500 uppercase tracking-wider">{user.role === 'admin' ? tHeader('superUser') : tHeader('creator')}</span>
                </div>
                <div className="relative group">
                   <button className="w-9 h-9 rounded-full bg-neutral-800 overflow-hidden border border-neutral-700">
                      <span aria-hidden="true" className="grid h-full w-full place-items-center text-sm font-semibold text-yellow-200">{Array.from(user.name)[0]?.toUpperCase()}</span>
                   </button>
                   <div className="absolute right-0 top-full mt-2 w-48 bg-neutral-900 border border-neutral-800 rounded-xl shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all transform origin-top-right">
                      <button onClick={handleLogout} className="w-full text-left px-4 py-3 text-sm text-red-400 hover:bg-neutral-800 first:rounded-t-xl last:rounded-b-xl flex items-center gap-2">
                        <LogOut size={14} /> {t('common.logout')}
                      </button>
                   </div>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setIsLoginOpen(true)}
                className="text-sm font-medium text-neutral-400 hover:text-white transition-colors"
              >
                {t('common.login')}
              </button>
            )}

            <LanguageSwitcher />

            <button
              onClick={handleOpenCreator}
              className="hidden sm:flex items-center gap-2 bg-white text-black px-5 py-2.5 rounded-full font-medium text-sm hover:bg-neutral-200 transition-all shadow-[0_0_20px_rgba(255,255,255,0.05)] hover:shadow-[0_0_25px_rgba(255,255,255,0.15)] transform active:scale-95"
            >
              <Plus size={18} />
              {user ? t('common.create') : t('common.tryDemo')}
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="container mx-auto px-6 py-12">

        {/* Intro Section */}
        <div className="mb-12 text-center max-w-3xl mx-auto">
           <h2 className="text-3xl md:text-4xl font-bold mb-4 text-white">
             {tHero('title')} <span className="text-yellow-400">{tHero('titleHighlight')}</span>
           </h2>
           <p className="text-neutral-400 text-lg">
             {tHero('description')}
           </p>
        </div>

        {/* Search Bar */}
        <div className="max-w-2xl mx-auto mb-12 relative">
           <div className="relative group">
              <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
                 <Search className="text-neutral-500 group-focus-within:text-yellow-400 transition-colors" size={20} />
              </div>
              <input
                type="text"
                placeholder={tSearch('placeholder')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-neutral-900/50 border border-neutral-800 text-white pl-12 pr-4 py-4 rounded-2xl focus:outline-none focus:border-yellow-400/50 focus:ring-1 focus:ring-yellow-400/50 transition-all placeholder:text-neutral-600"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute inset-y-0 right-4 flex items-center text-neutral-500 hover:text-white transition-colors"
                >
                  <span className="sr-only">Clear search</span>
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                </button>
              )}
           </div>
        </div>

        {/* Tabs / Navigation */}
        <div className="flex flex-col md:flex-row items-center justify-between mb-8 gap-6">
            <div className="flex bg-neutral-900/50 p-1 rounded-full border border-neutral-800 backdrop-blur-sm">
                <button
                    onClick={() => setActiveTab('gallery')}
                    className={`px-6 py-2 rounded-full text-sm font-medium transition-all ${activeTab === 'gallery' ? 'bg-white text-black shadow-lg' : 'text-neutral-500 hover:text-white'}`}
                >
                    {tTabs('gallery')}
                </button>
                <button
                    onClick={() => user ? setActiveTab('library') : setIsLoginOpen(true)}
                    className={`flex items-center gap-2 px-6 py-2 rounded-full text-sm font-medium transition-all ${activeTab === 'library' ? 'bg-white text-black shadow-lg' : 'text-neutral-500 hover:text-white'}`}
                >
                    {activeTab !== 'library' && <Lock size={12} className="opacity-50" />}
                    {tTabs('myLibrary')}
                </button>
                {user?.role === 'admin' && (
                    <Link href={`/${locale}/admin`} className="flex items-center gap-2 px-4 sm:px-6 py-2 rounded-full text-sm font-medium text-yellow-400 hover:bg-neutral-800 focus-visible:outline focus-visible:outline-yellow-400">
                        <ShieldCheck size={14} />
                        {t('admin.title')}
                    </Link>
                )}
            </div>

            <div className="flex items-center gap-2 text-sm text-neutral-400">
                <ImageIcon size={16} />
                <span>{showMainLoading ? t('common.loading') : `${templates.length} ${activeTab === 'gallery' ? tTabs('publicStyles') : tTabs('personalStyles')}`}</span>
            </div>
        </div>

        {/* The CSS grid lays out the first page before the browser reports its width. */}
        <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {templateColumns.map((column, columnIndex) => (
            <div key={columnIndex} className={columnCount === 1 ? 'contents' : 'flex min-w-0 flex-col gap-6'}>
              {column.map((template, index) => (
                <TemplateCard key={template.id} template={template} onSelect={handleSelectTemplate}
                  showStatus={activeTab === 'library'} priority={columnIndex === 0 && index === 0} />
              ))}
            </div>
          ))}
        </div>

        {failedTab === activeTab && (
          <div role="status" className="mt-6 flex items-center justify-center gap-3 text-sm text-neutral-300">
            <p>{tErrors('galleryLoadFailed')}</p>
            <button type="button" onClick={() => loadTemplates(true)} className="underline">{t('common.retry')}</button>
          </div>
        )}

        {/* Load More Button */}
        {!showMainLoading && hasMore && templates.length > 0 && (
            <div className="flex justify-center mt-12 mb-8">
                <button
                    onClick={() => loadTemplates(false)}
                    disabled={isFetching}
                    className="px-8 py-3 bg-neutral-900 border border-neutral-800 rounded-full text-white font-medium hover:bg-neutral-800 hover:border-neutral-700 transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    {isFetching ? (
                        <>
                            <div className="animate-spin w-4 h-4 border-2 border-white/50 border-t-white rounded-full"></div>
                            {t('common.loading')}
                        </>
                    ) : (
                        t('loadMore')
                    )}
                </button>
            </div>
        )}

        {/* Loading State */}
        {showMainLoading && (
           <div className="text-center py-20">
              <div className="animate-spin w-8 h-8 border-2 border-yellow-400 border-t-transparent rounded-full mx-auto mb-4"></div>
              <p className="text-neutral-500">{t('common.loading')}</p>
           </div>
        )}

        {/* Empty State */}
        {!showMainLoading && failedTab !== activeTab && templates.length === 0 && (
            <div className="text-center py-20 border border-dashed border-neutral-800 rounded-3xl bg-neutral-900/20 break-inside-avoid">
                <div className="w-16 h-16 bg-neutral-900 rounded-2xl flex items-center justify-center mx-auto mb-4 text-neutral-700">
                    <LayoutGrid size={32} />
                </div>
                <h3 className="text-lg font-medium text-neutral-300 mb-2">{tEmpty('noTemplates')}</h3>
                <p className="text-neutral-500 max-w-sm mx-auto mb-6">
                    {activeTab === 'library'
                        ? tEmpty('libraryEmpty')
                        : tEmpty('galleryEmpty')}
                </p>
                <button
                  onClick={handleOpenCreator}
                  className="px-6 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded-lg text-sm font-medium transition-colors"
                >
                   {tEmpty('createFirst')}
                </button>
            </div>
        )}
      </main>

      {/* Footer */}
      <footer className="w-full py-6 text-center border-t border-white/5 bg-[#050505] text-neutral-500 text-sm">
        <p>{tFooter('copyright')}</p>
      </footer>

      <button
            onClick={handleOpenCreator}
            className="sm:hidden fixed bottom-6 right-6 z-40 w-14 h-14 bg-yellow-400 text-black rounded-full flex items-center justify-center shadow-2xl"
      >
            <Plus size={24} />
      </button>

      {/* Modals */}
      {remixTemplate && !isLoginOpen && (
        <RemixModal template={remixTemplate} providers={personal?.providers ?? []} siteOptions={siteImageOptions} loggedIn={Boolean(user)} showMembershipPreview={showMembershipPreview} localPreview={localRemixPreview}
          siteCredits={user?.role === 'user' ? user.credits : undefined}
          onClose={() => { advancedRequest.current++; setRemixTemplate(null); }} onLogin={() => setIsLoginOpen(true)}
          onAdvanced={canOpenAdvanced ? () => openAdvancedTemplate(remixTemplate) : undefined}
          membershipHref={canOpenAdvanced ? undefined : '/' + locale + '/membership?from=remix'}
          onCredits={credits => setUser(current => current ? { ...current, credits } : null)} />
      )}

      <GeneratorModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        initialTemplate={selectedTemplate}
        onSaveTemplate={handleSaveTemplate}
        user={user}
        personalProviders={personal?.providers ?? []}
        siteOptions={siteImageOptions}
        localPreview={localRemixPreview}
        showMembershipPreview={showMembershipPreview}
        setUser={setUser}
        onLoginRequest={() => {
            setIsModalOpen(false);
            setIsLoginOpen(true);
        }}
      />

      <LoginModal
        isOpen={isLoginOpen}
        onClose={() => {
          setIsLoginOpen(false);
          setLoginError('');
        }}
        onLoginSuccess={handleLoginSuccess}
        initialError={loginError}
      />
    </div>
  );
}
