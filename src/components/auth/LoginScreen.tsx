import React, { useState } from 'react';
import { Building2, Eye, EyeOff, Lock, Mail, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { sendPasswordReset } from '../../services/firebase/authService';

export function LoginScreen() {
  const { login, isCloudConnected } = useAuth();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      await login(email, senha);
    } catch (err) {
      setError((err as Error).message || 'Erro ao efetuar login.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordReset = async () => {
    setError(null);
    setInfoMsg(null);
    setSendingReset(true);
    try {
      await sendPasswordReset(email);
      setInfoMsg(`Enviamos um link para definir/redefinir a senha para ${email.trim()}. Verifique sua caixa de entrada (ou spam).`);
    } catch (err) {
      setError((err as Error).message || 'Não foi possível enviar o e-mail de redefinição.');
    } finally {
      setSendingReset(false);
    }
  };

  const fillDemoAdmin = () => {
    setEmail('admin@obra.com');
    setSenha('admin123');
    setError(null);
  };

  return (
    <div
      className="min-h-screen w-full flex flex-col items-center justify-center p-4 sm:p-6 bg-slate-50 relative overflow-hidden"
      style={{
        backgroundImage:
          'radial-gradient(circle at 1px 1px, rgba(148, 163, 184, 0.25) 1px, transparent 0)',
        backgroundSize: '28px 28px',
      }}
    >
      {/* Discreet ambient glow */}
      <div className="pointer-events-none absolute -top-32 -right-32 w-96 h-96 rounded-full bg-blue-100/60 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -left-32 w-96 h-96 rounded-full bg-emerald-100/50 blur-3xl" />

      <div className="w-full max-w-[420px] relative z-10">
        {/* Brand header */}
        <div className="flex flex-col items-center text-center mb-7">
          <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center shadow-lg shadow-slate-900/15 mb-4">
            <Building2 className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            NEW LIFE Studios — Alvenaria
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Gestão e medição de alvenaria · 14 pavimentos tipo · 7 studios/andar
          </p>
        </div>

        {/* Main login card */}
        <div className="bg-white/95 backdrop-blur rounded-2xl border border-slate-200/80 shadow-floating p-6 sm:p-8">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Acesso ao sistema</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Entre com as credenciais autorizadas da obra
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full ${
                isCloudConnected
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                  : 'bg-amber-50 text-amber-700 border border-amber-200/80'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isCloudConnected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {isCloudConnected ? 'Firebase Cloud' : 'Modo Local Demo'}
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                E-mail
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seuemail@obra.com"
                  className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Senha
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-11 pl-10 pr-11 rounded-xl border border-slate-200 bg-slate-50/50 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600 rounded-lg transition"
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                {error}
              </div>
            )}

            {infoMsg && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800">
                {infoMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] disabled:opacity-60 text-white text-sm font-medium transition shadow-sm flex items-center justify-center gap-2"
            >
              {submitting ? 'Validando acesso...' : 'Entrar no painel'}
            </button>

            {isCloudConnected && (
              <div className="text-center pt-1">
                <button
                  type="button"
                  disabled={sendingReset}
                  onClick={handlePasswordReset}
                  className="text-xs font-medium text-slate-500 hover:text-blue-600 transition"
                >
                  {sendingReset
                    ? 'Enviando e-mail...'
                    : 'Esqueci minha senha / Definir nova senha por e-mail'}
                </button>
              </div>
            )}
          </form>

          {/* Demo credentials box shown ONLY when Firebase .env is not yet configured */}
          {!isCloudConnected && (
            <div className="mt-5 rounded-xl bg-blue-50/70 border border-blue-200/80 p-3.5">
              <div className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <div className="flex-1 text-xs text-blue-900">
                  <p className="font-medium">Ambiente local pronto para teste imediato</p>
                  <p className="text-blue-700/90 mt-0.5 leading-relaxed">
                    Configure <code className="font-mono text-[11px] bg-blue-100/80 px-1 rounded">.env</code> para sincronizar com seu projeto Firebase, ou teste agora com a conta Admin local:
                  </p>
                  <button
                    type="button"
                    onClick={fillDemoAdmin}
                    className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-800 underline underline-offset-2"
                  >
                    Preencher admin@obra.com / admin123
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Restricted registration notice */}
          <div className="mt-6 pt-5 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              Cadastro fechado: apenas o administrador pode criar novos acessos em{' '}
              <strong className="font-medium text-slate-600">Configurações</strong>.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
