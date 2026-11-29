import { createFileRoute, Link } from '@tanstack/react-router';
import { useState, useRef, useEffect } from 'react';
import { Users, Send, Layers, Brain, ShieldCheck, CheckCircle2, Activity, TrendingUp, DollarSign, Filter, Sliders, ArrowRight, Clock, Command, MessageSquare, ChevronRight, Info, Key, Briefcase, Home, Wallet, CreditCard, UserCheck, Scale, FileText, Cpu, Package } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { toast } from 'sonner';
import type { SyntheticArchetype, FocusGroupMessage, FocusGroupSession } from '@/types/simlab';
import { listSyntheticArchetypes, getOrCreateActiveFocusSession, listFocusGroupMessages, sendFocusGroupMessage } from '@/services/simlab.functions';
import { getSimLabKeyStatus, saveSimLabApiKey } from '@/services/api-orchestrator.functions';
import { getStoreSettings } from '@/services/store.functions';
import { getUserSession } from '@/services/auth.functions';
import {
  checkSessionVerticalAccess,
  type VerticalAccessCheckResult,
} from '@/lib/architecture/vertical-entitlement';
import { listAdminProducts, updateProduct } from '@/services/admin-catalog.functions';

export const Route = createFileRoute('/workspace/simlab/focus-group')({
  head: () => ({ meta: [{ title: 'Focus Group Sintético — Exploração Qualitativa | Waesy' }] }),
  loader: async () => {
    try {
      const session = await getUserSession().catch(() => null);
      const effectiveUserId = session?.id || session?.user?.id || null;
      const activeStoreId = session?.store_id || session?.memberships?.[0]?.store_id || null;
      const verticalAccess = checkSessionVerticalAccess(session, {
        pathname: '/workspace/simlab/focus-group',
      });
      if (effectiveUserId && activeStoreId && !verticalAccess.allowed) {
        return { store: null, verticalAccessDenied: verticalAccess };
      }
      const store = await getStoreSettings().catch(() => null);
      return { store, verticalAccessDenied: null };
    } catch (err) {
      console.error("[loader:workspace.simlab.focus-group] Unhandled loader error:", err);
      return { store: null, verticalAccessDenied: null };
    }
  },
  component: FocusGroupPage,
});

function FocusGroupPage() {
  const { store, verticalAccessDenied } = ((Route.useLoaderData?.() as {
    store?: any;
    verticalAccessDenied?: VerticalAccessCheckResult | null;
  }) || {});

  if (verticalAccessDenied) {
    return (
      <div className="min-h-96 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-border bg-card p-6 sm:p-8 text-center space-y-4">
          <h2 className="text-lg font-bold text-foreground">
            Plano não ativo em {verticalAccessDenied.targetLabel}
          </h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {verticalAccessDenied.reason}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
            <Button asChild className="w-full sm:w-auto h-11 min-h-11 px-5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Link to="/workspace/configuracoes/planos">Ativar Waesy Pro</Link>
            </Button>
            <Button asChild variant="outline" className="w-full sm:w-auto h-11 min-h-11 px-4 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Link to="/workspace">Ir para meu Painel</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <FocusGroupAuthorizedView store={store} />;
}

function FocusGroupAuthorizedView({ store }: { store?: any }) {
  const storeId = store?.id || '';
  const [session, setSession] = useState<FocusGroupSession | null>(null);
  const [availablePersonas, setAvailablePersonas] = useState<SyntheticArchetype[]>([]);
  const [selectedPersonas, setSelectedPersonas] = useState<SyntheticArchetype[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [inspectingPersona, setInspectingPersona] = useState<SyntheticArchetype | null>(null);
  const [isKeySheetOpen, setIsKeySheetOpen] = useState(false);
  const [keyProvider, setKeyProvider] = useState<'gemini' | 'groq' | 'openai'>('gemini');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [isSavingKey, setIsSavingKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<{ hasActiveKey: boolean; activeProvider: string | null; poolCount: number }>({
    hasActiveKey: false,
    activeProvider: null,
    poolCount: 0,
  });

  const [statements, setStatements] = useState<FocusGroupMessage[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<any[]>([]);
  const [isApplyModalOpen, setIsApplyModalOpen] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [appliedTitle, setAppliedTitle] = useState('');
  const [appliedDescription, setAppliedDescription] = useState('');
  const [appliedPriceCents, setAppliedPriceCents] = useState<number | undefined>(undefined);
  const [isApplyingToCatalog, setIsApplyingToCatalog] = useState(false);

  const feedEndRef = useRef<HTMLDivElement>(null);

  function handleOpenApplyModal(suggestionContent?: string) {
    if (suggestionContent) {
      setAppliedDescription(suggestionContent);
    }
    setIsApplyModalOpen(true);
  }

  async function handleApplyToCatalog() {
    if (!selectedProductId) {
      toast.error('Selecione um produto do catálogo.');
      return;
    }
    setIsApplyingToCatalog(true);
    try {
      await updateProduct({
        data: {
          id: selectedProductId,
          title: appliedTitle.trim() || undefined,
          description: appliedDescription.trim() || undefined,
          price_cents: appliedPriceCents,
        },
      });
      toast.success('Sugestão do SimLab aplicada ao catálogo com sucesso!');
      setIsApplyModalOpen(false);
    } catch (err: any) {
      toast.error('Erro ao atualizar produto no catálogo: ' + (err?.message || 'Falha de comunicação.'));
    } finally {
      setIsApplyingToCatalog(false);
    }
  }

  async function refreshKeyStatus() {
    try {
      const res = await getSimLabKeyStatus();
      if (res) setKeyStatus(res);
    } catch {
      // fallback
    }
  }

  useEffect(() => {
    async function loadData() {
      try {
        await refreshKeyStatus();

        // Perfis sintéticos curados; não são pessoas entrevistadas nem amostra IBGE.
        const rows = storeId ? await listSyntheticArchetypes({ data: { storeId } }) : [];
        if (rows && rows.length > 0) {
          setAvailablePersonas(rows);
          const initialSelection = rows.slice(0, 3);
          setSelectedPersonas(initialSelection);

          // 2. Inicializar ou recuperar sessão de Focus Group
          if (storeId) {
            const sessRes = await getOrCreateActiveFocusSession({
              data: {
                storeId,
                personaIds: initialSelection.map(p => p.id)
              }
            });

            if (sessRes?.session) {
              setSession(sessRes.session);

              // 3. Carregar histórico de mensagens
              const messages = await listFocusGroupMessages({
                data: { sessionId: sessRes.session.id }
              });

              if (messages && messages.length > 0) {
                setStatements(messages);
              }
            }
          }
        }

        // 4. Carregar produtos do catálogo para fechamento de ciclo (GAP-004 / NC-008)
        try {
          const prodsRes = await listAdminProducts({ data: { limit: 100 } });
          const prodsList = Array.isArray(prodsRes) ? prodsRes : ((prodsRes as any)?.items || []);
          if (prodsList.length > 0) {
            setCatalogProducts(prodsList);
            setSelectedProductId(prodsList[0].id);
            setAppliedTitle(prodsList[0].title || '');
            setAppliedPriceCents(prodsList[0].price_cents);
          }
        } catch (catErr: any) {
          console.warn('Erro ao carregar produtos para SimLab:', catErr?.message);
        }
      } catch (e: any) {
        console.warn('Erro ao carregar dados do SimLab Focus Group:', e.message);
      }
    }
    loadData();
  }, [storeId]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [statements, isProcessing]);

  function handleTogglePersona(p: SyntheticArchetype) {
    if (selectedPersonas.some(x => x.id === p.id)) {
      if (selectedPersonas.length <= 1) {
        toast.error('Selecione ao menos um perfil sintético.');
        return;
      }
      setSelectedPersonas(selectedPersonas.filter(x => x.id !== p.id));
    } else {
      if (selectedPersonas.length >= 5) {
        toast.error('Limite operacional: máximo de 5 perfis por pergunta neste console.');
        return;
      }
      setSelectedPersonas([...selectedPersonas, p]);
    }
  }

  async function handleSaveKey(e: React.FormEvent) {
    e.preventDefault();
    if (!apiKeyInput.trim()) {
      toast.error('Insira uma chave de API válida.');
      return;
    }

    setIsSavingKey(true);
    try {
      const res = await saveSimLabApiKey({
        data: {
          provider: keyProvider,
          apiKey: apiKeyInput.trim(),
          label: `Chave ${keyProvider.toUpperCase()} (SimLab Studio)`
        }
      });

      if (res?.success) {
        toast.success(`Chave ${keyProvider.toUpperCase()} ativada com sucesso!`);
        setApiKeyInput('');
        setIsKeySheetOpen(false);
        await refreshKeyStatus();
      }
    } catch (err: any) {
      toast.error('Falha ao salvar chave: ' + err.message);
    } finally {
      setIsSavingKey(false);
    }
  }

  async function handleTriggerInquiry(e: React.FormEvent) {
    e.preventDefault();
    if (!inputMessage.trim() || isProcessing) return;
    if (!session?.id) {
      toast.error('A sessão do workspace ainda não está pronta. Recarregue e tente novamente.');
      return;
    }

    const queryText = inputMessage.trim();
    setInputMessage('');
    setIsProcessing(true);

    // Adiciona feedback otimista da mensagem do moderador
    const tempModMsg: FocusGroupMessage = {
      id: 'mod-' + Date.now(),
          session_id: session.id,
      sender_type: 'moderator_user',
          sender_id: 'moderator',
          sender_name: 'Pesquisador do workspace',
      content: queryText,
      created_at: new Date().toISOString(),
    };
    setStatements(prev => [...prev, tempModMsg]);

    try {
      const result = await sendFocusGroupMessage({
        data: {
          sessionId: session.id,
          userMessage: queryText,
          selectedPersonas: selectedPersonas,
        }
      });

      if (result?.success && result.newMessages.length > 0) {
        setStatements(prev => {
          const filtered = prev.filter(m => m.id !== tempModMsg.id);
          return [...filtered, ...result.newMessages];
        });
        toast.success(`Respostas hipotéticas geradas para ${selectedPersonas.length} perfis sintéticos.`);
      }
    } catch (err: any) {
      setStatements(prev => prev.filter(m => m.id !== tempModMsg.id));
      setInputMessage(queryText);
      toast.error('Falha ao processar simulação: ' + err.message);
    } finally {
      setIsProcessing(false);
    }
  }

  return (
    <div className="w-full min-h-full bg-background text-foreground flex flex-col font-sans selection:bg-primary/20">
      {/* Level 2: TopBar Flutuante com Glassmorphism Apple HIG */}
      <header className="sticky top-0 z-30 bg-background/90 border-b border-border/40 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="size-9 rounded-lg bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
            <Layers className="size-4.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold tracking-tight text-foreground">Focus Group</h1>
              <Badge variant="secondary" className="text-xs font-medium py-0 px-2 text-primary bg-primary/10 border border-primary/20">
                Reações sintéticas
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Respostas hipotéticas geradas por IA sobre perfis sintéticos; sem probabilidade de compra ou forecast.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Status do Motor Cognitivo */}
          {keyStatus.hasActiveKey ? (
            <Badge className="bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 text-xs font-medium py-1 px-3 gap-2 h-8">
              <Cpu className="size-3.5 text-emerald-500" />
              <span>Chave configurada ({keyStatus.activeProvider?.toUpperCase()})</span>
            </Badge>
          ) : (
            <Badge className="bg-sky-500/10 text-sky-600 border border-sky-500/20 text-xs font-medium py-1 px-3 gap-2 h-8">
              <Brain className="size-3.5 text-sky-500" />
              <span>Disponibilidade verificada ao enviar</span>
            </Badge>
          )}

          {/* Botão de Fechamento de Ciclo no Catálogo (GAP-004 / NC-008) */}
          <Button
            variant="default"
            size="sm"
            onClick={() => handleOpenApplyModal()}
            className="h-8 rounded-lg text-xs font-semibold gap-2 min-h-11 sm:min-h-0"
          >
            <CheckCircle2 className="size-3.5" />
            <span>Aplicar ao Catálogo</span>
          </Button>

          {/* Botão de Governança de Chaves */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsKeySheetOpen(true)}
            className="h-8 rounded-lg text-xs font-medium gap-2 border-border/80 min-h-11 sm:min-h-0"
          >
            <Key className="size-3.5" />
            <span>Chave de IA</span>
          </Button>

          <Badge className="bg-muted text-muted-foreground border-border/60 text-xs font-medium py-1 px-3 gap-2 h-8">
            <Activity className="size-3 text-emerald-500" />
            {selectedPersonas.length} de {availablePersonas.length} Personas Ativas
          </Badge>
        </div>
      </header>

      {/* Grid Principal: Terminal de 2 Colunas */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* Barra Horizontal Compacta Mobile */}
        <div className="lg:hidden border-b border-border/40 bg-card p-3 space-y-2 shrink-0">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium px-1">
            <span className="flex items-center gap-2">
              <Users className="size-3" />
              Bancada Amostral ({selectedPersonas.length}/{availablePersonas.length})
            </span>
            <span className="text-xs">Toque para alternar</span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar py-1">
            {availablePersonas.map((p) => {
              const isSelected = selectedPersonas.some(x => x.id === p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleTogglePersona(p)}
                  className={`h-11 px-3 rounded-lg border text-xs font-medium shrink-0 flex items-center gap-2 transition-colors duration-200 min-h-11 ${
                    isSelected
                      ? 'bg-card border-border shadow-xs text-foreground ring-1 ring-primary/30'
                      : 'bg-muted/30 border-transparent text-muted-foreground opacity-60'
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >
                  <span className="truncate max-w-28">{p.display_name}</span>
                  <Badge variant="secondary" className="text-xs py-0 px-2 rounded-sm">
                    {p.abep_social_class}
                  </Badge>
                </button>
              );
            })}
          </div>
        </div>

        {/* Painel Lateral Desktop: Bancada Amostral com Currículos e Finanças */}
        <aside className="hidden lg:block w-88 border-r border-border/60 bg-card p-4 space-y-4 overflow-y-auto no-scrollbar shrink-0">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium pb-2 border-b border-border/40">
            <span className="flex items-center gap-2">
              <Users className="size-3.5" />
              Bancada Amostral Ativa
            </span>
            <span className="font-semibold text-foreground">{selectedPersonas.length} selecionadas</span>
          </div>

          <div className="space-y-3">
            {availablePersonas.map((p) => {
              const isSelected = selectedPersonas.some(x => x.id === p.id);
              const profession = p.curriculum?.profession_title || (p.decision_heuristics as any)?.occupation || 'Ocupação não informada';

              return (
                <div
                  key={p.id}
                  className={`p-4 rounded-lg border transition-colors duration-200 min-h-11 ${
                    isSelected 
                      ? 'bg-card border-border/90 shadow-xs ring-1 ring-border/80' 
                      : 'bg-muted/20 border-transparent opacity-60 hover:opacity-100 hover:bg-muted/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }} className="flex-1 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => handleTogglePersona(p)}>
                      <p className="text-xs font-semibold text-foreground truncate">{p.display_name}</p>
                      <p className="text-xs text-muted-foreground truncate mt-1">
                        {profession}
                      </p>
                    </div>
                    <Badge variant="secondary" className="text-xs font-semibold py-1 px-2 shrink-0">
                      {p.abep_social_class}
                    </Badge>
                  </div>

                  <div className="mt-3 pt-3 border-t border-border/40 space-y-1 text-2xs text-muted-foreground">
                    <p>{p.median_income_brl == null ? 'Renda: não informada' : 'Renda: preenchida, origem não verificada'}</p>
                    <p>Origem: {p.source_profile_type || p.profile_origin || 'desconhecida'} · calibração: {p.calibration_status || 'desconhecida'}</p>
                  </div>

                  {/* Ação de Inspecionar Ficha 360° */}
                  <div className="mt-3 pt-2 border-t border-border/30 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => handleTogglePersona(p)}
                      className="text-xs text-primary font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {isSelected ? 'Desmarcar' : 'Incluir na Bancada'}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setInspectingPersona(p);
                      }}
                      className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <FileText className="size-3" />
                      <span>Perfil da Persona</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Painel Central: respostas sintéticas com proveniência explícita */}
        <main className="flex-1 flex flex-col bg-background">
          <div className="flex-1 p-6 overflow-y-auto space-y-4 no-scrollbar">
            <div className="rounded-lg border border-border/80 bg-card divide-y divide-border/40 shadow-xs overflow-hidden">
              {statements.length === 0 && (
                <div className="p-6 text-center space-y-2">
                  <MessageSquare className="mx-auto size-5 text-muted-foreground" />
                  <p className="text-xs font-semibold text-foreground">Nenhuma pergunta ou resposta nesta sessão</p>
                  <p className="text-2xs text-muted-foreground">Selecione perfis sintéticos e envie uma pergunta. Se a IA falhar, nenhuma resposta será inventada.</p>
                </div>
              )}
              {statements.map((s) => {
                const isModerator = s.sender_type === 'moderator_user';
                const isScientist = s.sender_type === 'squad_scientist';
                const matchedPersona = availablePersonas.find(p => p.id === s.sender_id);

                return (
                  <div key={s.id} className={`p-4.5 flex items-start gap-4 transition-colors ${
                    isModerator ? 'bg-primary/5' : isScientist ? 'bg-blue-500/5' : 'bg-transparent'
                  }`}>
                    <div className={`size-8 rounded-lg flex items-center justify-center shrink-0 mt-1 text-xs font-bold ${
                      isModerator 
                        ? 'bg-primary text-primary-foreground' 
                        : isScientist 
                        ? 'bg-blue-500/10 text-blue-600 border border-blue-500/20' 
                        : 'bg-muted text-foreground border border-border/60'
                    }`}>
                      {isModerator ? <Command className="size-4" /> : isScientist ? <ShieldCheck className="size-4" /> : <Activity className="size-4" />}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-semibold text-foreground">{s.sender_name}</p>
                          {matchedPersona && (
                            <button
                              type="button"
                              onClick={() => setInspectingPersona(matchedPersona)}
                              className="text-xs text-muted-foreground hover:text-primary underline flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                          <span>ver perfil e proveniência</span>
                            </button>
                          )}
                        </div>
                        <span className="text-xs text-muted-foreground flex items-center gap-1">
                          <Clock className="size-3" />
                          {new Date(s.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <p className="text-sm text-foreground/90 mt-2 leading-relaxed">
                      {s.content}
                      </p>
                      {isModerator ? (
                        <Badge variant="outline" className="mt-2 text-2xs">Pergunta do pesquisador</Badge>
                      ) : s.provenance?.record_kind === 'llm_generated_synthetic_qualitative_response' ? (
                        <Badge variant="outline" className="mt-2 text-2xs">Resposta hipotética de IA · não é cliente real</Badge>
                      ) : (
                        <Badge variant="secondary" className="mt-2 text-2xs">Registro legado · origem desconhecida</Badge>
                      )}

                      {!isModerator && (
                        <div className="mt-3 pt-2 border-t border-border/30 flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => handleOpenApplyModal(s.content)}
                            className="text-xs text-primary font-medium hover:underline flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                          >
                            <CheckCircle2 className="size-3" />
                            <span>Aplicar esta sugestão ao catálogo</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {isProcessing && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-2 px-1">
                <span className="size-2 rounded-full bg-primary animate-pulse motion-reduce:animate-none" />
                Gerando respostas qualitativas para os perfis selecionados...
              </div>
            )}
            <div ref={feedEndRef} />
          </div>

          {/* Barra Inferior de Entrada (Level 2) */}
          <footer className="p-4 border-t border-border/60 bg-background/90 ">
            <form onSubmit={handleTriggerInquiry} className="flex items-center gap-3 w-full">
              <Input
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                placeholder="Faça uma pergunta sobre a oferta, preço, mensagem ou proposta..."
                className="flex-1 h-11 rounded-lg text-sm bg-card border-border/80 focus-visible:ring-1 focus-visible:ring-primary min-h-11"
                disabled={isProcessing}
              />
              <Button
                type="submit"
                disabled={isProcessing || !inputMessage.trim()}
                className="h-11 px-6 rounded-lg font-medium text-xs gap-2 min-h-11 shrink-0"
              >
                <span>Gerar reações hipotéticas</span>
                <ArrowRight className="size-3.5" />
              </Button>
            </form>
          </footer>
        </main>
      </div>

      {/* ── SHEET 1: PERFIL SINTÉTICO E PROVENIÊNCIA ── */}
      <Sheet open={!!inspectingPersona} onOpenChange={(open) => !open && setInspectingPersona(null)}>
        <SheetContent side="right" size="wide" className="w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl xl:max-w-6xl overflow-y-auto overscroll-contain p-6 space-y-6">
          {inspectingPersona && (
            <>
              <SheetHeader className="space-y-2">
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className="text-xs">Perfil sintético · classe {inspectingPersona.abep_social_class}</Badge>
                  <Badge variant="outline" className="text-xs">{inspectingPersona.region} · {inspectingPersona.age} anos</Badge>
                </div>
                <SheetTitle className="text-base font-bold">{inspectingPersona.display_name}</SheetTitle>
                <SheetDescription className="text-xs text-muted-foreground">
                  Personagem sintético. Origem: {inspectingPersona.source_profile_type || inspectingPersona.profile_origin || "desconhecida"}. Calibração: {inspectingPersona.calibration_status || "desconhecida"}.
                </SheetDescription>
              </SheetHeader>

              <div className="rounded-lg border border-warning/30 bg-warning/5 p-4 text-xs text-warning-strong ">
                Os atributos abaixo descrevem um perfil de simulação; não são ficha de uma pessoa real, dados de microdados individuais nem evidência de compra.
              </div>

              <div className="rounded-lg border border-border/70 p-4 space-y-3 bg-muted/20">
                <div className="flex items-center gap-2 text-xs font-semibold"><Briefcase className="size-4 text-primary" /><span>Contexto informado do perfil</span></div>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div><dt className="text-muted-foreground">Ocupação</dt><dd className="font-medium">{inspectingPersona.curriculum?.profession_title || (inspectingPersona.decision_heuristics as any)?.occupation || "Não informada"}</dd></div>
                  <div><dt className="text-muted-foreground">Cidade/região</dt><dd className="font-medium">{(inspectingPersona.decision_heuristics as any)?.city || "Não informada"} · {inspectingPersona.region}</dd></div>
                  <div><dt className="text-muted-foreground">Renda mensal</dt><dd className="font-medium">{inspectingPersona.median_income_brl == null ? "Não informada" : `R$ ${inspectingPersona.median_income_brl.toLocaleString("pt-BR")}`} · fonte não verificada</dd></div>
                  <div><dt className="text-muted-foreground">Fonte/calibração</dt><dd className="font-medium">{inspectingPersona.source_profile_type || "legada desconhecida"} · {inspectingPersona.calibration_status || "desconhecida"}</dd></div>
                </dl>
              </div>

              <div className="rounded-lg border border-border/70 p-4 space-y-2 bg-muted/20">
                <h4 className="text-xs font-semibold">Descrição comportamental fornecida ao modelo</h4>
                <p className="text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap">
                  {inspectingPersona.bio || (inspectingPersona.decision_heuristics as any)?.profile_text || "Nenhuma descrição comportamental foi fornecida."}
                </p>
              </div>

              <div className="rounded-lg border border-border/70 p-4 space-y-2 bg-muted/20">
                <h4 className="text-xs font-semibold">Limitação</h4>
                <p className="text-xs leading-relaxed text-muted-foreground">Traços numéricos ou informações ausentes não devem ser tratados como observações ou parâmetros calibrados. Respostas geradas por LLM são hipóteses qualitativas, não respostas de clientes.</p>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* ── SHEET 2: GOVERNANÇA DE CHAVES DE IA (GEMINI / GROQ / OPENAI) ── */}
      <Sheet open={isKeySheetOpen} onOpenChange={setIsKeySheetOpen}>
        <SheetContent side="right" size="wide" className="w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl xl:max-w-6xl p-6 space-y-5 overscroll-contain">
          <SheetHeader className="space-y-1">
            <div className="flex items-center gap-2">
              <Key className="size-4 text-primary" />
              <SheetTitle className="text-base font-bold text-foreground">
                Conectar Provedor de IA Real
              </SheetTitle>
            </div>
            <SheetDescription className="text-xs text-muted-foreground">
              Insira sua chave de API para ativar inferência cognitiva viva com LLM no SimLab e Squads.
            </SheetDescription>
          </SheetHeader>

          <form onSubmit={handleSaveKey} className="space-y-4">
            <div className="space-y-2">
              <label className="text-xs font-medium text-foreground">Provedor de IA</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setKeyProvider('gemini')}
                  className={`h-10 rounded-lg border text-xs font-medium transition-colors duration-200 ${
                    keyProvider === 'gemini' 
                      ? 'bg-primary text-primary-foreground border-primary' 
                      : 'bg-muted/40 border-border/80 text-muted-foreground'
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11 sm:min-h-0`}
                >
                  Google Gemini
                </button>
                <button
                  type="button"
                  onClick={() => setKeyProvider('groq')}
                  className={`h-10 rounded-lg border text-xs font-medium transition-colors duration-200 ${
                    keyProvider === 'groq' 
                      ? 'bg-primary text-primary-foreground border-primary' 
                      : 'bg-muted/40 border-border/80 text-muted-foreground'
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11 sm:min-h-0`}
                >
                  Groq (Llama)
                </button>
                <button
                  type="button"
                  onClick={() => setKeyProvider('openai')}
                  className={`h-10 rounded-lg border text-xs font-medium transition-colors duration-200 ${
                    keyProvider === 'openai' 
                      ? 'bg-primary text-primary-foreground border-primary' 
                      : 'bg-muted/40 border-border/80 text-muted-foreground'
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11 sm:min-h-0`}
                >
                  OpenAI
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-foreground">Chave de API ({keyProvider.toUpperCase()})</label>
              <Input
                type="password"
                placeholder={keyProvider === 'gemini' ? 'AIzaSy...' : keyProvider === 'groq' ? 'gsk_...' : 'sk-...'}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                className="h-11 rounded-lg text-xs bg-card border-border/80 font-mono"
              />
              <p className="text-xs text-muted-foreground leading-relaxed">
                A chave é criptografada e armazenada no Supabase (`api_key_pools`), habilitando chamadas seguras server-side.
              </p>
            </div>

            <div className="pt-2">
              <Button
                type="submit"
                disabled={isSavingKey || !apiKeyInput.trim()}
                className="w-full h-11 rounded-lg font-medium text-xs gap-2 min-h-11"
              >
                {isSavingKey ? 'Salvando e Testando...' : 'Salvar e Ativar Chave'}
              </Button>
            </div>
          </form>

          <div className="pt-4 border-t border-border/50 space-y-2 text-xs">
            <p className="font-semibold text-foreground">Status Atual:</p>
            <div className="p-3 rounded-lg border border-border/60 bg-muted/20 space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Chave ativa detectada:</span>
                <span className={keyStatus.hasActiveKey ? 'text-emerald-600 font-semibold' : 'text-warning-strong font-semibold'}>
                  {keyStatus.hasActiveKey ? `Sim (${keyStatus.activeProvider?.toUpperCase()})` : 'Não (provedor de IA não configurado)'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Chaves na pool:</span>
                <span className="font-semibold text-foreground">{keyStatus.poolCount} cadastradas</span>
              </div>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* ── DIALOG 3: APLICAR SUGESTÕES DO SIMLAB AO CATÁLOGO REAL (GAP-004 / NC-008) ── */}
      <Dialog open={isApplyModalOpen} onOpenChange={setIsApplyModalOpen}>
        <DialogContent className="sm:max-w-xl p-6 space-y-4">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <Package className="size-5 text-primary" />
              <DialogTitle className="text-base font-bold">Aplicar Insights do SimLab ao Catálogo</DialogTitle>
            </div>
            <DialogDescription className="text-xs text-muted-foreground">
              Transfira as melhorias qualitativas, argumentos de venda e ajustes de preço diretamente para um produto real da loja.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs">
            <div className="space-y-2">
              <label className="font-semibold text-foreground">Produto de Destino no Catálogo</label>
              <select
                value={selectedProductId}
                onChange={(e) => {
                  const pid = e.target.value;
                  setSelectedProductId(pid);
                  const found = catalogProducts.find((p) => p.id === pid);
                  if (found) {
                    setAppliedTitle(found.title || '');
                    setAppliedPriceCents(found.price_cents);
                  }
                }}
                className="w-full h-11 px-3 rounded-lg border border-border bg-card text-foreground text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11 cursor-pointer"
              >
                {catalogProducts.length === 0 ? (
                  <option value="">Nenhum produto cadastrado na loja</option>
                ) : (
                  catalogProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} (R$ {(p.price_cents / 100).toFixed(2)})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="space-y-2">
              <label className="font-semibold text-foreground">Título Aprimorado</label>
              <Input
                value={appliedTitle}
                onChange={(e) => setAppliedTitle(e.target.value)}
                placeholder="Título refinado do produto..."
                className="h-11 rounded-lg text-xs min-h-11"
              />
            </div>

            <div className="space-y-2">
              <label className="font-semibold text-foreground">Descrição / Copy Persuasiva Sugerida</label>
              <Textarea
                value={appliedDescription}
                onChange={(e) => setAppliedDescription(e.target.value)}
                placeholder="Insira ou ajuste os argumentos e copy validados na simulação..."
                rows={4}
                className="rounded-lg text-xs resize-y"
              />
            </div>

            <div className="space-y-2">
              <label className="font-semibold text-foreground">Preço Ajustado (em centavos, opcional)</label>
              <Input
                type="number"
                value={appliedPriceCents ?? ''}
                onChange={(e) => setAppliedPriceCents(e.target.value ? Number(e.target.value) : undefined)}
                placeholder="Ex: 4990 para R$ 49,90"
                className="h-11 rounded-lg text-xs min-h-11"
              />
            </div>
          </div>

          <DialogFooter className="flex flex-col sm:flex-row gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsApplyModalOpen(false)}
              className="h-11 rounded-lg text-xs font-semibold min-h-11"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={isApplyingToCatalog || !selectedProductId}
              onClick={handleApplyToCatalog}
              className="h-11 rounded-lg text-xs font-semibold gap-2 min-h-11"
            >
              <Package className="size-4" />
              <span>{isApplyingToCatalog ? "Atualizando Catálogo..." : "Confirmar e Atualizar Produto"}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
