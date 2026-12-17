'use client';

import { useState, useEffect, useCallback } from 'react';
import { formatCpf, onlyDigits } from '@/lib/cpf';
import './portal.css';

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

const WEEKDAYS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const TIPO_LABELS = {
  extra_50: 'Extra 50%',
  extra_100: 'Extra 100%',
  domingo_menos_1: 'Domingo -1',
  falta: 'Falta',
  pagamento_horas: 'Pagamento de Horas',
};

const QUICK_HOURS = ['0.5', '1', '1.5', '2', '3', '4', '8'];

function getInitials(name) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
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
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y} • ${weekday}`;
}

export default function PortalColaboradorPage() {
  // 'checking' | 'cpf' | 'confirm' | 'authenticated'
  const [authStep, setAuthStep] = useState('checking');
  const [cpfInput, setCpfInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [candidate, setCandidate] = useState(null);

  // Dashboard state
  const [portalData, setPortalData] = useState(null);
  const [loadingData, setLoadingData] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(null);
  const [selectedYear, setSelectedYear] = useState(null);

  // Add/Edit Extra Hour Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMov, setEditingMov] = useState(null);
  const [formState, setFormState] = useState({
    tipo: 'extra_50',
    data_registro: '',
    horas: '',
  });
  const [savingMov, setSavingMov] = useState(false);

  // Delete Confirm Modal
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingMov, setDeletingMov] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((msg, type = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, msg, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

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
        setPortalData(null);
        setAuthStep('cpf');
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
  }, [addToast]);

  useEffect(() => {
    loadPortalData();
  }, [loadPortalData]);

  // ====== CPF LOOKUP ======
  const handleLookupCpf = async (e) => {
    e.preventDefault();
    setAuthError('');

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
      setAuthStep('confirm');
    } catch {
      setAuthError('Erro ao consultar CPF. Tente novamente.');
    } finally {
      setAuthLoading(false);
    }
  };

  // ====== IDENTITY CONFIRMATION ======
  const handleConfirmIdentity = async () => {
    if (!candidate) return;
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await fetch('/api/portal/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cpf: onlyDigits(cpfInput),
          funcionario_id: candidate.id,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Não foi possível confirmar sua identidade.');
        setAuthStep('cpf');
        return;
      }

      await loadPortalData();
    } catch {
      setAuthError('Erro de conexão. Tente novamente.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRejectIdentity = () => {
    setCandidate(null);
    setCpfInput('');
    setAuthError('');
    setAuthStep('cpf');
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/portal/logout', { method: 'POST' });
    } finally {
      setPortalData(null);
      setCandidate(null);
      setCpfInput('');
      setAuthError('');
      setAuthStep('cpf');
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

  // ====== EXTRA HOURS MODAL ======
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
      addToast('Informe uma quantidade de horas válida (ex: 1, 1.5, 2).', 'error');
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

      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || 'Erro ao salvar hora extra.', 'error');
        return;
      }

      addToast(
        editingMov ? 'Hora extra atualizada com sucesso!' : 'Hora extra lançada com sucesso!',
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

  // ====== RENDER: LOADING INITIAL SESSION ======
  if (authStep === 'checking') {
    return (
      <div className="portal-auth-wrap">
        <div className="portal-auth-card" style={{ textAlign: 'center', padding: '2.5rem 1.5rem' }}>
          <div className="portal-brand-icon" style={{ margin: '0 auto 1rem' }}>⏱</div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
            Carregando seu portal...
          </p>
        </div>
      </div>
    );
  }

  // ====== RENDER: CPF INPUT OR IDENTITY CONFIRMATION ======
  if (authStep === 'cpf' || authStep === 'confirm') {
    return (
      <div className="portal-auth-wrap">
        <div className="portal-auth-card">
          <div className="portal-brand">
            <div className="portal-brand-icon">⏱</div>
            <h1>Portal do Colaborador</h1>
            <p>
              {authStep === 'cpf'
                ? 'Digite seu CPF para consultar seu saldo e lançar suas horas extras.'
                : 'Encontramos seu cadastro. Confirme se os dados abaixo são seus.'}
            </p>
          </div>

          {authError && <div className="portal-error-box">{authError}</div>}

          {authStep === 'cpf' ? (
            <form onSubmit={handleLookupCpf}>
              <div className="portal-field">
                <label htmlFor="portal-cpf">Seu CPF</label>
                <input
                  id="portal-cpf"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  className="portal-cpf-input"
                  placeholder="000.000.000-00"
                  maxLength={14}
                  value={cpfInput}
                  onChange={(e) => setCpfInput(formatCpf(e.target.value))}
                  autoFocus
                  required
                />
              </div>

              <button
                type="submit"
                className="portal-btn portal-btn-primary portal-btn-full"
                disabled={authLoading || onlyDigits(cpfInput).length !== 11}
              >
                {authLoading ? 'Verificando...' : 'Continuar'}
              </button>
            </form>
          ) : (
            <div>
              <div className="portal-confirm-box">
                <div className="portal-avatar-lg">{getInitials(candidate?.nome)}</div>
                <div className="portal-confirm-label">Você é este colaborador?</div>
                <div className="portal-confirm-name">{candidate?.nome}</div>
                <div className="portal-confirm-loja">{candidate?.loja}</div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <button
                  type="button"
                  className="portal-btn portal-btn-primary portal-btn-full"
                  onClick={handleConfirmIdentity}
                  disabled={authLoading}
                >
                  {authLoading ? 'Entrando...' : '✓ Sim, sou eu'}
                </button>
                <button
                  type="button"
                  className="portal-btn portal-btn-secondary portal-btn-full"
                  onClick={handleRejectIdentity}
                  disabled={authLoading}
                >
                  Não sou eu, digitar outro CPF
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ====== RENDER: AUTHENTICATED EMPLOYEE DASHBOARD ======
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
    <div className="portal-shell">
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

      {/* STICKY HEADER */}
      <header className="portal-header">
        <div className="portal-header-inner">
          <div className="portal-user-info">
            <div className="portal-avatar-sm">{getInitials(emp?.nome)}</div>
            <div className="portal-user-text">
              <div className="portal-user-name">{emp?.nome}</div>
              <div className="portal-user-loja">{emp?.loja || 'Banco de Horas'}</div>
            </div>
          </div>

          <button type="button" className="portal-logout-btn" onClick={handleLogout}>
            Sair
          </button>
        </div>
      </header>

      {/* MAIN CONTAINER */}
      <main className="portal-main">
        {/* MONTH SWITCHER */}
        <section className="portal-month-bar">
          <button
            type="button"
            className="portal-month-nav-btn"
            onClick={() => handleChangeMonth(-1)}
            disabled={loadingData}
            aria-label="Mês anterior"
          >
            ‹
          </button>

          <div className="portal-month-center">
            <span className="portal-month-title">
              {selectedMonth !== null ? `${MONTH_NAMES[selectedMonth]} ${selectedYear}` : '...'}
            </span>
            <span className={`portal-month-pill ${isCurrentMonth ? 'current' : 'readonly'}`}>
              {isCurrentMonth ? 'Mês atual' : 'Somente visualização'}
            </span>
          </div>

          <button
            type="button"
            className="portal-month-nav-btn"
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
            className="portal-back-current"
            onClick={handleBackToCurrentMonth}
          >
            ↩ Voltar para o mês atual
          </button>
        )}

        {/* HERO BALANCE CARD */}
        <section className="portal-balance-card">
          <div className="portal-balance-top">
            <div>
              <div className="portal-balance-label">Saldo Total Atualizado</div>
              <div className={`portal-balance-value ${saldoClass}`}>
                {formatHours(saldoAtual, true)}
              </div>
            </div>
            <span className={`portal-balance-tag ${saldoClass}`}>
              {saldoStatusLabel}
            </span>
          </div>

          <div className="portal-stats-grid">
            <div className="portal-stat-box">
              <div className="portal-stat-label">Saldo Anterior</div>
              <div className="portal-stat-val">
                {formatHours(resumo?.saldo_anterior ?? 0, true)}
              </div>
            </div>

            <div className="portal-stat-box">
              <div className="portal-stat-label">Extras no Mês</div>
              <div className="portal-stat-val" style={{ color: 'var(--success)' }}>
                {formatHours(resumo?.total_creditos ?? 0, true)}
              </div>
              <div className="portal-stat-sub">
                50%: {formatHours(resumo?.extra_50 ?? 0)} · 100%: {formatHours(resumo?.extra_100 ?? 0)}
              </div>
            </div>

            <div className="portal-stat-box">
              <div className="portal-stat-label">Débitos no Mês</div>
              <div className="portal-stat-val" style={{ color: (resumo?.total_debitos ?? 0) > 0 ? 'var(--danger)' : 'var(--text-primary)' }}>
                {(resumo?.total_debitos ?? 0) > 0 ? `-${formatHours(resumo.total_debitos)}` : '0h'}
              </div>
            </div>
          </div>
        </section>

        {/* PRIMARY CTA OR READONLY NOTICE */}
        {isCurrentMonth ? (
          <button
            type="button"
            className="portal-btn portal-btn-primary portal-btn-full"
            onClick={openNewExtraModal}
          >
            ＋ Lançar Hora Extra (50% ou 100%)
          </button>
        ) : (
          <div className="portal-readonly-banner">
            🔒 Meses anteriores ficam disponíveis apenas para consulta. Para lançar ou alterar horas extras, acesse o mês atual.
          </div>
        )}

        {/* MOVEMENTS LIST */}
        <div className="portal-section-header">
          <h2 className="portal-section-title">Movimentações do Mês</h2>
          <span className="portal-section-count">
            {movimentacoes.length} {movimentacoes.length === 1 ? 'registro' : 'registros'}
          </span>
        </div>

        {loadingData ? (
          <div className="portal-empty">
            <p>Carregando movimentações...</p>
          </div>
        ) : movimentacoes.length === 0 ? (
          <div className="portal-empty">
            <div className="portal-empty-icon">📋</div>
            <p style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
              Nenhuma movimentação neste mês
            </p>
            <p style={{ fontSize: '0.84rem', marginTop: '0.3rem' }}>
              {isCurrentMonth
                ? 'Toque no botão acima para registrar suas horas extras 50% ou 100%.'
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
                <article key={mov.id} className="portal-mov-card">
                  <div className="portal-mov-row">
                    <div className="portal-mov-left">
                      <span className={`portal-type-badge ${mov.tipo}`}>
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

                  <div className="portal-mov-actions">
                    {canEdit ? (
                      <div className="portal-mov-btn-group">
                        <button
                          type="button"
                          className="portal-action-chip"
                          onClick={() => openEditExtraModal(mov)}
                        >
                          ✏️ Editar
                        </button>
                        <button
                          type="button"
                          className="portal-action-chip delete"
                          onClick={() => setDeleteTarget(mov)}
                        >
                          🗑️ Excluir
                        </button>
                      </div>
                    ) : (
                      <span className="portal-mov-lock">
                        {!isExtra
                          ? '🔒 Lançamento administrativo (somente visualização)'
                          : '🔒 Mês fechado (somente visualização)'}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* BOTTOM SHEET: LANÇAR / EDITAR HORA EXTRA */}
      {modalOpen && (
        <div
          className="portal-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingMov) setModalOpen(false);
          }}
        >
          <div className="portal-modal-sheet">
            <div className="portal-sheet-handle" />
            <div className="portal-sheet-header">
              <h3>{editingMov ? '✏️ Editar Hora Extra' : '➕ Lançar Hora Extra'}</h3>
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
              <div className="portal-field">
                <label>Tipo de Hora Extra</label>
                <div className="portal-type-grid">
                  <button
                    type="button"
                    className={`portal-type-option ${formState.tipo === 'extra_50' ? 'active-50' : ''}`}
                    onClick={() => setFormState((prev) => ({ ...prev, tipo: 'extra_50' }))}
                  >
                    <strong>Extra 50%</strong>
                    <span>Dias úteis / sábado</span>
                  </button>
                  <button
                    type="button"
                    className={`portal-type-option ${formState.tipo === 'extra_100' ? 'active-100' : ''}`}
                    onClick={() => setFormState((prev) => ({ ...prev, tipo: 'extra_100' }))}
                  >
                    <strong>Extra 100%</strong>
                    <span>Domingo / feriado</span>
                  </button>
                </div>
              </div>

              <div className="portal-field">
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

              <div className="portal-field">
                <label htmlFor="portal-horas">Quantidade de Horas</label>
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

              <div className="portal-sheet-footer">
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
                      ? 'Salvar Alteração'
                      : 'Salvar Hora Extra'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRM MODAL */}
      {deleteTarget && (
        <div
          className="portal-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingMov) setDeleteTarget(null);
          }}
        >
          <div className="portal-modal-sheet">
            <div className="portal-sheet-handle" />
            <div className="portal-sheet-header">
              <h3>🗑️ Excluir Hora Extra</h3>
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

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', lineHeight: 1.5 }}>
              Tem certeza que deseja excluir o lançamento de{' '}
              <strong style={{ color: 'var(--text-primary)' }}>
                {TIPO_LABELS[deleteTarget.tipo]} ({formatHours(deleteTarget.horas_debito_credito, true)})
              </strong>{' '}
              do dia{' '}
              <strong style={{ color: 'var(--text-primary)' }}>
                {formatDatePt(deleteTarget.data_registro)}
              </strong>
              ?
            </p>

            <div className="portal-sheet-footer">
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
