'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { formatCpf, onlyDigits } from '@/lib/cpf';
import './portal.css';

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

const WEEKDAYS_PT = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

const TIPO_LABELS = {
  extra_50: 'Hora Extra 50%',
  extra_100: 'Hora Extra 100%',
  domingo_menos_1: 'Domingo -1',
  falta: 'Falta',
  pagamento_horas: 'Pagamento de Horas',
};

const QUICK_HOURS = ['0.5', '1', '1.5', '2', '3', '4', '6', '8'];
const TAB_SESSION_KEY = 'portal_tab_active';
const IDLE_TIMEOUT_MS = 60 * 60 * 1000; // 60 minutos

function getInitials(name) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getFirstName(name) {
  if (!name) return 'Colaborador';
  return name.trim().split(/\s+/)[0];
}

function formatHours(val, showSign = false) {
  const num = Number(parseFloat(val || 0).toFixed(2));
  const absStr = String(Math.abs(num)).replace('.', ',');
  if (num > 0) return `${showSign ? '+' : ''}${absStr}h`;
  if (num < 0) return `-${absStr}h`;
  return '0h';
}

function formatDatePt(dateValue) {
  if (!dateValue) return '—';
  const iso = String(dateValue).split('T')[0];
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekday = WEEKDAYS_PT[dt.getUTCDay()];
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')} • ${weekday}`;
}

export default function PortalColaboradorPage() {
  // 'checking' | 'cpf' | 'confirm' | 'pin_setup' | 'pin_login' | 'authenticated'
  const [authStep, setAuthStep] = useState('checking');
  const [cpfInput, setCpfInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [pinConfirmInput, setPinConfirmInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [candidate, setCandidate] = useState(null);

  // Dashboard state
  const [portalData, setPortalData] = useState(null);
  const [loadingData, setLoadingData] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(null);
  const [selectedYear, setSelectedYear] = useState(null);

  // Add/Edit Extra Hour Sheet
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMov, setEditingMov] = useState(null);
  const [formState, setFormState] = useState({
    tipo: 'extra_50',
    data_registro: '',
    horas: '',
  });
  const [savingMov, setSavingMov] = useState(false);

  // Delete Confirm Sheet
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingMov, setDeletingMov] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState([]);
  const idleTimerRef = useRef(null);

  const addToast = useCallback((msg, type = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, msg, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  const resetToCpfScreen = useCallback((noticeMessage = '') => {
    try {
      sessionStorage.removeItem(TAB_SESSION_KEY);
    } catch {
      // ignore storage errors
    }
    setPortalData(null);
    setCandidate(null);
    setCpfInput('');
    setPinInput('');
    setPinConfirmInput('');
    setAuthError('');
    setForgotSent(false);
    setAuthNotice(noticeMessage);
    setAuthStep('cpf');
  }, []);

  const handleLogout = useCallback(async (reason = 'manual') => {
    try {
      await fetch('/api/portal/logout', { method: 'POST' });
    } finally {
      resetToCpfScreen(
        reason === 'timeout'
          ? 'Sua sessão foi encerrada automaticamente após 60 minutos de inatividade.'
          : ''
      );
    }
  }, [resetToCpfScreen]);

  const loadPortalData = useCallback(async (month = null, year = null) => {
    setLoadingData(true);
    try {
      const params = new URLSearchParams();
      if (month !== null && year !== null) {
        params.set('month', String(month));
        params.set('year', String(year));
      }
      params.set('_t', String(Date.now()));

      const res = await fetch(`/api/portal/me?${params.toString()}`, {
        cache: 'no-store',
      });

      if (res.status === 401) {
        resetToCpfScreen();
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || 'Erro ao carregar seus dados.', 'error');
        return;
      }

      setPortalData(data);
      setSelectedMonth(data.periodo.month);
      setSelectedYear(data.periodo.year);
      setAuthStep('authenticated');
    } catch {
      addToast('Erro de conexão com o servidor.', 'error');
      setAuthStep((prev) => (prev === 'checking' ? 'cpf' : prev));
    } finally {
      setLoadingData(false);
    }
  }, [addToast, resetToCpfScreen]);

  // ====== INITIAL CHECK: EXIGE NOVO LOGIN SE A PÁGINA/ABA FOI FECHADA ======
  useEffect(() => {
    let isTabActive = false;
    try {
      isTabActive = sessionStorage.getItem(TAB_SESSION_KEY) === '1';
    } catch {
      isTabActive = false;
    }

    if (!isTabActive) {
      // Página/aba foi fechada e aberta novamente: limpa qualquer cookie anterior
      fetch('/api/portal/logout', { method: 'POST' })
        .catch(() => {})
        .finally(() => setAuthStep('cpf'));
      return;
    }

    loadPortalData();
  }, [loadPortalData]);

  // ====== AUTO LOGOUT POR INATIVIDADE (60 MINUTOS) ======
  useEffect(() => {
    if (authStep !== 'authenticated') {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      return;
    }

    const resetIdleTimer = () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      idleTimerRef.current = setTimeout(() => {
        handleLogout('timeout');
      }, IDLE_TIMEOUT_MS);
    };

    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetIdleTimer, { passive: true }));
    resetIdleTimer();

    return () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      events.forEach((ev) => window.removeEventListener(ev, resetIdleTimer));
    };
  }, [authStep, handleLogout]);

  // ====== CPF LOOKUP ======
  const handleLookupCpf = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    setForgotSent(false);

    const digits = onlyDigits(cpfInput);
    if (digits.length !== 11) {
      setAuthError('Digite os 11 números do seu CPF.');
      return;
    }

    setAuthLoading(true);
    try {
      const res = await fetch('/api/portal/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpf: digits }),
      });

      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'CPF não encontrado.');
        return;
      }

      setCandidate(data.funcionario);
      setPinInput('');
      setPinConfirmInput('');

      if (data.funcionario.has_pin) {
        setAuthStep('pin_login');
      } else {
        setAuthStep('confirm');
      }
    } catch {
      setAuthError('Erro ao consultar CPF. Tente novamente.');
    } finally {
      setAuthLoading(false);
    }
  };

  // ====== SUBMIT PIN (PRIMEIRO ACESSO OU LOGIN) ======
  const handleSubmitPin = async (e) => {
    e.preventDefault();
    if (!candidate) return;
    setAuthError('');

    const pinDigits = onlyDigits(pinInput);
    if (pinDigits.length !== 4) {
      setAuthError('Digite os 4 números da sua senha.');
      return;
    }

    if (authStep === 'pin_setup') {
      const confirmDigits = onlyDigits(pinConfirmInput);
      if (pinDigits !== confirmDigits) {
        setAuthError('As duas senhas não coincidem. Digite os mesmos 4 números.');
        return;
      }
    }

    setAuthLoading(true);
    try {
      const res = await fetch('/api/portal/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cpf: onlyDigits(cpfInput),
          funcionario_id: candidate.id,
          pin: pinDigits,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Não foi possível entrar.');
        setPinInput('');
        return;
      }

      try {
        sessionStorage.setItem(TAB_SESSION_KEY, '1');
      } catch {
        // ignore
      }

      await loadPortalData();
    } catch {
      setAuthError('Erro de conexão. Tente novamente.');
    } finally {
      setAuthLoading(false);
    }
  };

  // ====== FORGOT PIN REQUEST ======
  const handleForgotPin = async () => {
    if (!candidate) return;
    setAuthError('');
    setForgotLoading(true);
    try {
      const res = await fetch('/api/portal/forgot-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cpf: onlyDigits(cpfInput),
          funcionario_id: candidate.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Erro ao enviar solicitação.');
        return;
      }
      setForgotSent(true);
      setCandidate((prev) => (prev ? { ...prev, pin_reset_requested: true } : prev));
    } catch {
      setAuthError('Erro de conexão ao enviar solicitação.');
    } finally {
      setForgotLoading(false);
    }
  };

  // ====== MONTH NAVIGATION ======
  const handleChangeMonth = (delta) => {
    if (selectedMonth === null || selectedYear === null || !portalData) return;
    let nextMonth = selectedMonth + delta;
    let nextYear = selectedYear;

    if (nextMonth < 0) {
      nextMonth = 11;
      nextYear -= 1;
    } else if (nextMonth > 11) {
      nextMonth = 0;
      nextYear += 1;
    }

    const { current_month, current_year } = portalData.periodo;
    if (nextYear > current_year || (nextYear === current_year && nextMonth > current_month)) {
      return;
    }

    setSelectedMonth(nextMonth);
    setSelectedYear(nextYear);
    loadPortalData(nextMonth, nextYear);
  };

  const handleBackToCurrentMonth = () => {
    if (!portalData) return;
    const { current_month, current_year } = portalData.periodo;
    setSelectedMonth(current_month);
    setSelectedYear(current_year);
    loadPortalData(current_month, current_year);
  };

  // ====== EXTRA HOURS SHEET ======
  const openNewExtraModal = () => {
    if (!portalData?.periodo?.is_current_month) return;
    setEditingMov(null);
    setFormState({
      tipo: 'extra_50',
      data_registro: portalData.periodo.today,
      horas: '',
    });
    setModalOpen(true);
  };

  const openEditExtraModal = (mov) => {
    if (!portalData?.periodo?.is_current_month) return;
    setEditingMov(mov);
    setFormState({
      tipo: mov.tipo === 'extra_100' ? 'extra_100' : 'extra_50',
      data_registro: mov.data_registro ? String(mov.data_registro).split('T')[0] : portalData.periodo.today,
      horas: String(Math.abs(parseFloat(mov.horas_debito_credito || 0))),
    });
    setModalOpen(true);
  };

  const handleSaveExtra = async (e) => {
    e.preventDefault();
    if (!formState.data_registro) {
      addToast('Selecione o dia da hora extra.', 'error');
      return;
    }
    const parsedHoras = parseFloat(String(formState.horas).replace(',', '.'));
    if (isNaN(parsedHoras) || parsedHoras <= 0 || parsedHoras > 24) {
      addToast('Informe uma quantidade válida (ex: 1, 1.5, 2).', 'error');
      return;
    }

    setSavingMov(true);
    try {
      const url = editingMov
        ? `/api/portal/movimentacoes/${editingMov.id}`
        : '/api/portal/movimentacoes';
      const method = editingMov ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo: formState.tipo,
          data_registro: formState.data_registro,
          horas: parsedHoras,
        }),
      });

      if (res.status === 401) {
        resetToCpfScreen('Sua sessão expirou. Faça login novamente.');
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || 'Erro ao salvar hora extra.', 'error');
        return;
      }

      addToast(
        editingMov ? 'Hora extra atualizada!' : 'Hora extra lançada com sucesso!',
        'success'
      );
      setModalOpen(false);
      await loadPortalData(selectedMonth, selectedYear);
    } catch {
      addToast('Erro de conexão ao salvar.', 'error');
    } finally {
      setSavingMov(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeletingMov(true);
    try {
      const res = await fetch(`/api/portal/movimentacoes/${deleteTarget.id}`, {
        method: 'DELETE',
      });

      if (res.status === 401) {
        resetToCpfScreen('Sua sessão expirou. Faça login novamente.');
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || 'Erro ao excluir lançamento.', 'error');
        return;
      }

      addToast('Hora extra excluída.', 'success');
      setDeleteTarget(null);
      await loadPortalData(selectedMonth, selectedYear);
    } catch {
      addToast('Erro de conexão ao excluir.', 'error');
    } finally {
      setDeletingMov(false);
    }
  };

  // ====== RENDER: LOADING ======
  if (authStep === 'checking') {
    return (
      <div className="portal-root">
        <div className="portal-auth-screen" style={{ justifyContent: 'center', alignItems: 'center', gap: '1rem' }}>
          <div className="portal-avatar-xl" style={{ marginBottom: 0 }}>⏱</div>
          <p style={{ color: '#94a3b8', fontSize: '1.05rem', fontWeight: 600 }}>
            Carregando suas horas...
          </p>
        </div>
      </div>
    );
  }

  // ====== RENDER: STEP 1 — CPF ======
  if (authStep === 'cpf') {
    const cpfDigitsCount = onlyDigits(cpfInput).length;

    return (
      <div className="portal-root">
        <form className="portal-auth-screen" onSubmit={handleLookupCpf}>
          <div className="portal-auth-top">
            <div className="portal-app-badge">
              <span className="portal-app-badge-icon">⏱</span>
              <span>TimeFlow • Colaborador</span>
            </div>

            <div className="portal-auth-heading">
              <h1>Acesse seu banco de horas</h1>
              <p>Informe seu CPF para consultar seu saldo e registrar suas horas extras.</p>
            </div>

            {authNotice && <div className="portal-info-box">{authNotice}</div>}
            {authError && <div className="portal-error-box">{authError}</div>}

            <div className="portal-cpf-block">
              <label htmlFor="portal-cpf" className="portal-field-label">
                <span>Número do CPF</span>
                <span className="portal-digit-counter">{cpfDigitsCount}/11</span>
              </label>
              <input
                id="portal-cpf"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                className="portal-cpf-input"
                placeholder="000.000.000-00"
                maxLength={14}
                value={cpfInput}
                onChange={(e) => {
                  setAuthError('');
                  setCpfInput(formatCpf(e.target.value));
                }}
                autoFocus
                required
              />
            </div>
          </div>

          <div className="portal-auth-bottom">
            <button
              type="submit"
              className="portal-btn portal-btn-primary portal-btn-full"
              disabled={authLoading || cpfDigitsCount !== 11}
            >
              {authLoading ? 'Verificando CPF...' : 'Continuar →'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // ====== RENDER: STEP 2A — FIRST ACCESS IDENTITY CONFIRM ======
  if (authStep === 'confirm') {
    return (
      <div className="portal-root">
        <div className="portal-auth-screen">
          <div className="portal-auth-top">
            <div className="portal-app-badge">
              <span className="portal-app-badge-icon">✓</span>
              <span>Primeiro Acesso</span>
            </div>

            <div className="portal-auth-heading">
              <h1>É você mesmo?</h1>
              <p>Confirme seu nome e unidade para cadastrar sua senha de 4 números.</p>
            </div>

            <div className="portal-confirm-card">
              <div className="portal-avatar-xl">{getInitials(candidate?.nome)}</div>
              <div className="portal-confirm-eyebrow">Colaborador encontrado</div>
              <div className="portal-confirm-name">{candidate?.nome}</div>
              <div className="portal-confirm-loja">{candidate?.loja}</div>
            </div>
          </div>

          <div className="portal-auth-bottom">
            <button
              type="button"
              className="portal-btn portal-btn-success portal-btn-full"
              onClick={() => {
                setAuthError('');
                setPinInput('');
                setPinConfirmInput('');
                setAuthStep('pin_setup');
              }}
            >
              ✓ Sim, sou eu — Criar senha
            </button>
            <button
              type="button"
              className="portal-btn portal-btn-secondary portal-btn-full"
              onClick={() => resetToCpfScreen()}
            >
              Não sou eu, trocar CPF
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ====== RENDER: STEP 2B — CREATE 4-DIGIT PIN (FIRST ACCESS) ======
  if (authStep === 'pin_setup') {
    const pinDigits = onlyDigits(pinInput);
    const confirmDigits = onlyDigits(pinConfirmInput);

    return (
      <div className="portal-root">
        <form className="portal-auth-screen" onSubmit={handleSubmitPin}>
          <div className="portal-auth-top">
            <div className="portal-app-badge">
              <span className="portal-app-badge-icon">🔐</span>
              <span>Criar Senha</span>
            </div>

            <div className="portal-auth-heading">
              <h1>Crie sua senha de 4 números</h1>
              <p>Você usará essa senha junto com seu CPF nos próximos acessos.</p>
            </div>

            <div className="portal-user-pill">
              <div className="portal-avatar-md">{getInitials(candidate?.nome)}</div>
              <div className="portal-user-meta">
                <div className="portal-greeting">{candidate?.nome}</div>
                <div className="portal-loja-sub">{candidate?.loja}</div>
              </div>
            </div>

            {authError && <div className="portal-error-box">{authError}</div>}

            <div>
              <label htmlFor="portal-pin-new" className="portal-field-label">
                <span>Escolha 4 números</span>
                <span className="portal-digit-counter">{pinDigits.length}/4</span>
              </label>
              <input
                id="portal-pin-new"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                className="portal-pin-input"
                placeholder="••••"
                maxLength={4}
                value={pinInput}
                onChange={(e) => {
                  setAuthError('');
                  setPinInput(onlyDigits(e.target.value).slice(0, 4));
                }}
                autoFocus
                required
              />
            </div>

            <div>
              <label htmlFor="portal-pin-confirm" className="portal-field-label">
                <span>Repita os 4 números</span>
                <span className="portal-digit-counter">{confirmDigits.length}/4</span>
              </label>
              <input
                id="portal-pin-confirm"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                className="portal-pin-input"
                placeholder="••••"
                maxLength={4}
                value={pinConfirmInput}
                onChange={(e) => {
                  setAuthError('');
                  setPinConfirmInput(onlyDigits(e.target.value).slice(0, 4));
                }}
                required
              />
            </div>
          </div>

          <div className="portal-auth-bottom">
            <button
              type="submit"
              className="portal-btn portal-btn-success portal-btn-full"
              disabled={authLoading || pinDigits.length !== 4 || confirmDigits.length !== 4}
            >
              {authLoading ? 'Salvando senha...' : 'Salvar senha e entrar'}
            </button>
            <button
              type="button"
              className="portal-btn portal-btn-secondary portal-btn-full"
              onClick={() => resetToCpfScreen()}
              disabled={authLoading}
            >
              Voltar
            </button>
          </div>
        </form>
      </div>
    );
  }

  // ====== RENDER: STEP 2C — LOGIN WITH EXISTING 4-DIGIT PIN ======
  if (authStep === 'pin_login') {
    const pinDigits = onlyDigits(pinInput);

    return (
      <div className="portal-root">
        <form className="portal-auth-screen" onSubmit={handleSubmitPin}>
          <div className="portal-auth-top">
            <div className="portal-app-badge">
              <span className="portal-app-badge-icon">🔐</span>
              <span>Acesso com Senha</span>
            </div>

            <div className="portal-auth-heading">
              <h1>Olá, {getFirstName(candidate?.nome)}!</h1>
              <p>Digite sua senha de 4 números para acessar seu banco de horas.</p>
            </div>

            <div className="portal-user-pill">
              <div className="portal-avatar-md">{getInitials(candidate?.nome)}</div>
              <div className="portal-user-meta">
                <div className="portal-greeting">{candidate?.nome}</div>
                <div className="portal-loja-sub">{candidate?.loja}</div>
              </div>
            </div>

            {authError && <div className="portal-error-box">{authError}</div>}

            {forgotSent ? (
              <div className="portal-success-box">
                ✅ Solicitação enviada ao administrativo! Assim que sua senha for redefinida, acesse novamente com seu CPF para criar uma nova senha de 4 números.
              </div>
            ) : candidate?.pin_reset_requested ? (
              <div className="portal-info-box">
                ⏳ Você já solicitou a redefinição de senha. Aguarde o administrativo liberar o novo cadastro.
              </div>
            ) : null}

            <div>
              <label htmlFor="portal-pin-login" className="portal-field-label">
                <span>Senha de 4 números</span>
                <span className="portal-digit-counter">{pinDigits.length}/4</span>
              </label>
              <input
                id="portal-pin-login"
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                className="portal-pin-input"
                placeholder="••••"
                maxLength={4}
                value={pinInput}
                onChange={(e) => {
                  setAuthError('');
                  setPinInput(onlyDigits(e.target.value).slice(0, 4));
                }}
                autoFocus
                required
              />
            </div>

            {!forgotSent && (
              <button
                type="button"
                className="portal-link-btn"
                onClick={handleForgotPin}
                disabled={forgotLoading || authLoading}
              >
                {forgotLoading ? 'Enviando solicitação...' : 'Esqueci minha senha'}
              </button>
            )}
          </div>

          <div className="portal-auth-bottom">
            <button
              type="submit"
              className="portal-btn portal-btn-primary portal-btn-full"
              disabled={authLoading || pinDigits.length !== 4}
            >
              {authLoading ? 'Entrando...' : 'Entrar →'}
            </button>
            <button
              type="button"
              className="portal-btn portal-btn-secondary portal-btn-full"
              onClick={() => resetToCpfScreen()}
              disabled={authLoading}
            >
              Trocar CPF
            </button>
          </div>
        </form>
      </div>
    );
  }

  // ====== RENDER: AUTHENTICATED NATIVE APP DASHBOARD ======
  const emp = portalData?.funcionario;
  const periodo = portalData?.periodo;
  const resumo = portalData?.resumo;
  const movimentacoes = portalData?.movimentacoes || [];
  const isCurrentMonth = Boolean(periodo?.is_current_month);

  const saldoAtual = resumo?.saldo_atual ?? 0;
  const saldoClass = saldoAtual > 0 ? 'positive' : saldoAtual < 0 ? 'negative' : 'zero';
  const saldoStatusLabel =
    saldoAtual > 0 ? 'Crédito' : saldoAtual < 0 ? 'Débito' : 'Zerado';

  return (
    <div className="portal-root">
      {/* TOASTS */}
      {toasts.length > 0 && (
        <div className="portal-toast-stack">
          {toasts.map((t) => (
            <div key={t.id} className={`portal-toast ${t.type}`}>
              {t.msg}
            </div>
          ))}
        </div>
      )}

      <div className="portal-app-shell">
        {/* STICKY APP HEADER */}
        <header className="portal-header">
          <div className="portal-header-row">
            <div className="portal-user-row">
              <div className="portal-avatar-md">{getInitials(emp?.nome)}</div>
              <div className="portal-user-meta">
                <div className="portal-greeting">Olá, {getFirstName(emp?.nome)}</div>
                <div className="portal-loja-sub">{emp?.loja || 'Banco de Horas'}</div>
              </div>
            </div>

            <button type="button" className="portal-logout-btn" onClick={() => handleLogout('manual')}>
              Sair
            </button>
          </div>
        </header>

        {/* MAIN CONTENT */}
        <main className="portal-main">
          {/* MONTH SWITCHER */}
          <section className="portal-month-bar">
            <button
              type="button"
              className="portal-month-arrow"
              onClick={() => handleChangeMonth(-1)}
              disabled={loadingData}
              aria-label="Mês anterior"
            >
              ‹
            </button>

            <div className="portal-month-center">
              <span className="portal-month-name">
                {selectedMonth !== null ? `${MONTH_NAMES[selectedMonth]} ${selectedYear}` : '...'}
              </span>
              <span className={`portal-month-badge ${isCurrentMonth ? 'current' : 'readonly'}`}>
                {isCurrentMonth ? 'Mês atual' : 'Somente visualização'}
              </span>
            </div>

            <button
              type="button"
              className="portal-month-arrow"
              onClick={() => handleChangeMonth(1)}
              disabled={loadingData || isCurrentMonth}
              aria-label="Próximo mês"
            >
              ›
            </button>
          </section>

          {!isCurrentMonth && (
            <button
              type="button"
              className="portal-back-today"
              onClick={handleBackToCurrentMonth}
            >
              ↩ Voltar para o mês atual
            </button>
          )}

          {/* HERO BALANCE CARD */}
          <section className="portal-hero-card">
            <div className="portal-hero-top">
              <div>
                <div className="portal-hero-label">Saldo total atualizado</div>
                <div className={`portal-hero-value ${saldoClass}`}>
                  {formatHours(saldoAtual, true)}
                </div>
              </div>
              <span className={`portal-status-pill ${saldoClass}`}>
                {saldoStatusLabel}
              </span>
            </div>

            <div className="portal-metrics-grid">
              <div className="portal-metric-tile">
                <div className="portal-metric-label">Saldo anterior</div>
                <div className="portal-metric-value">
                  {formatHours(resumo?.saldo_anterior ?? 0, true)}
                </div>
              </div>

              <div className="portal-metric-tile">
                <div className="portal-metric-label">Débitos no mês</div>
                <div className={`portal-metric-value ${(resumo?.total_debitos ?? 0) > 0 ? 'red' : ''}`}>
                  {(resumo?.total_debitos ?? 0) > 0 ? `-${formatHours(resumo.total_debitos)}` : '0h'}
                </div>
              </div>

              <div className="portal-metric-tile">
                <div className="portal-metric-label">Extra 50%</div>
                <div className="portal-metric-value green">
                  {formatHours(resumo?.extra_50 ?? 0, (resumo?.extra_50 ?? 0) > 0)}
                </div>
              </div>

              <div className="portal-metric-tile">
                <div className="portal-metric-label">Extra 100%</div>
                <div className="portal-metric-value cyan">
                  {formatHours(resumo?.extra_100 ?? 0, (resumo?.extra_100 ?? 0) > 0)}
                </div>
              </div>
            </div>
          </section>

          {!isCurrentMonth && (
            <div className="portal-readonly-banner">
              🔒 Meses anteriores ficam disponíveis apenas para consulta. Para lançar ou alterar horas extras, volte ao mês atual.
            </div>
          )}

          {/* MOVEMENTS LIST */}
          <div className="portal-section-head">
            <h2 className="portal-section-title">Lançamentos do mês</h2>
            <span className="portal-section-count">
              {movimentacoes.length} {movimentacoes.length === 1 ? 'item' : 'itens'}
            </span>
          </div>

          {loadingData ? (
            <div className="portal-empty">
              <p className="portal-empty-title">Carregando lançamentos...</p>
            </div>
          ) : movimentacoes.length === 0 ? (
            <div className="portal-empty">
              <div className="portal-empty-icon">📋</div>
              <p className="portal-empty-title">Nenhum lançamento neste mês</p>
              <p className="portal-empty-desc">
                {isCurrentMonth
                  ? 'Toque no botão abaixo para adicionar suas horas extras 50% ou 100%.'
                  : 'Não houve registros de horas neste período.'}
              </p>
            </div>
          ) : (
            <div className="portal-mov-list">
              {movimentacoes.map((mov) => {
                const val = parseFloat(mov.horas_debito_credito || 0);
                const isExtra = mov.tipo === 'extra_50' || mov.tipo === 'extra_100';
                const canEdit = isCurrentMonth && isExtra;

                return (
                  <article key={mov.id} className={`portal-mov-card accent-${mov.tipo}`}>
                    <div className="portal-mov-main">
                      <div className="portal-mov-info">
                        <span className="portal-mov-type">
                          {TIPO_LABELS[mov.tipo] || mov.tipo}
                        </span>
                        <span className="portal-mov-date">
                          {formatDatePt(mov.data_registro)}
                        </span>
                      </div>

                      <div className={`portal-mov-hours ${val >= 0 ? 'credit' : 'debit'}`}>
                        {formatHours(val, true)}
                      </div>
                    </div>

                    <div className="portal-mov-footer">
                      {canEdit ? (
                        <div className="portal-mov-actions">
                          <button
                            type="button"
                            className="portal-mov-btn"
                            onClick={() => openEditExtraModal(mov)}
                          >
                            ✏️ Editar
                          </button>
                          <button
                            type="button"
                            className="portal-mov-btn delete"
                            onClick={() => setDeleteTarget(mov)}
                          >
                            🗑️ Excluir
                          </button>
                        </div>
                      ) : (
                        <span className="portal-mov-lock">
                          {!isExtra
                            ? '🔒 Registro administrativo (somente leitura)'
                            : '🔒 Mês fechado (somente leitura)'}
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </main>

        {/* STICKY BOTTOM CTA DOCK (ONLY IN CURRENT MONTH) */}
        {isCurrentMonth && (
          <div className="portal-bottom-dock">
            <div className="portal-bottom-dock-inner">
              <button
                type="button"
                className="portal-btn portal-btn-primary portal-btn-full"
                onClick={openNewExtraModal}
              >
                ＋ Lançar Hora Extra
              </button>
            </div>
          </div>
        )}
      </div>

      {/* NATIVE BOTTOM SHEET: ADD / EDIT EXTRA HOURS */}
      {modalOpen && (
        <div
          className="portal-sheet-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingMov) setModalOpen(false);
          }}
        >
          <div className="portal-sheet">
            <div className="portal-sheet-handle" />
            <div className="portal-sheet-header">
              <h3>{editingMov ? 'Editar Hora Extra' : 'Nova Hora Extra'}</h3>
              <button
                type="button"
                className="portal-close-btn"
                onClick={() => setModalOpen(false)}
                disabled={savingMov}
                aria-label="Fechar"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveExtra}>
              <div className="portal-form-group">
                <label>Tipo de hora extra</label>
                <div className="portal-type-grid">
                  <button
                    type="button"
                    className={`portal-type-card ${formState.tipo === 'extra_50' ? 'active-50' : ''}`}
                    onClick={() => setFormState((prev) => ({ ...prev, tipo: 'extra_50' }))}
                  >
                    <strong>Extra 50%</strong>
                    <span>Dias úteis / sábado</span>
                  </button>
                  <button
                    type="button"
                    className={`portal-type-card ${formState.tipo === 'extra_100' ? 'active-100' : ''}`}
                    onClick={() => setFormState((prev) => ({ ...prev, tipo: 'extra_100' }))}
                  >
                    <strong>Extra 100%</strong>
                    <span>Domingo / feriado</span>
                  </button>
                </div>
              </div>

              <div className="portal-form-group">
                <label htmlFor="portal-data">Dia</label>
                <input
                  id="portal-data"
                  type="date"
                  className="portal-input"
                  min={periodo?.min_date}
                  max={periodo?.max_date}
                  value={formState.data_registro}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, data_registro: e.target.value }))
                  }
                  required
                />
              </div>

              <div className="portal-form-group">
                <label htmlFor="portal-horas">Quantidade de horas</label>
                <input
                  id="portal-horas"
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min="0.5"
                  max="24"
                  className="portal-input"
                  placeholder="Ex: 1.5 ou 2"
                  value={formState.horas}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, horas: e.target.value }))
                  }
                  required
                />
                <div className="portal-quick-hours">
                  {QUICK_HOURS.map((h) => (
                    <button
                      key={h}
                      type="button"
                      className={`portal-quick-chip ${String(formState.horas) === h ? 'active' : ''}`}
                      onClick={() => setFormState((prev) => ({ ...prev, horas: h }))}
                    >
                      {h.replace('.', ',')}h
                    </button>
                  ))}
                </div>
              </div>

              <div className="portal-sheet-actions">
                <button
                  type="button"
                  className="portal-btn portal-btn-secondary"
                  style={{ flex: 1 }}
                  onClick={() => setModalOpen(false)}
                  disabled={savingMov}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="portal-btn portal-btn-primary"
                  style={{ flex: 2 }}
                  disabled={savingMov}
                >
                  {savingMov
                    ? 'Salvando...'
                    : editingMov
                      ? 'Salvar alteração'
                      : 'Salvar hora extra'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* NATIVE BOTTOM SHEET: CONFIRM DELETE */}
      {deleteTarget && (
        <div
          className="portal-sheet-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingMov) setDeleteTarget(null);
          }}
        >
          <div className="portal-sheet">
            <div className="portal-sheet-handle" />
            <div className="portal-sheet-header">
              <h3>Excluir lançamento?</h3>
              <button
                type="button"
                className="portal-close-btn"
                onClick={() => setDeleteTarget(null)}
                disabled={deletingMov}
                aria-label="Fechar"
              >
                ✕
              </button>
            </div>

            <p style={{ color: '#cbd5e1', fontSize: '1rem', lineHeight: 1.5 }}>
              Deseja realmente excluir{' '}
              <strong style={{ color: '#ffffff' }}>
                {TIPO_LABELS[deleteTarget.tipo]} ({formatHours(deleteTarget.horas_debito_credito, true)})
              </strong>{' '}
              do dia{' '}
              <strong style={{ color: '#ffffff' }}>
                {formatDatePt(deleteTarget.data_registro)}
              </strong>
              ?
            </p>

            <div className="portal-sheet-actions">
              <button
                type="button"
                className="portal-btn portal-btn-secondary"
                style={{ flex: 1 }}
                onClick={() => setDeleteTarget(null)}
                disabled={deletingMov}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="portal-btn portal-btn-danger"
                style={{ flex: 1 }}
                onClick={handleConfirmDelete}
                disabled={deletingMov}
              >
                {deletingMov ? 'Excluindo...' : 'Sim, excluir'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
