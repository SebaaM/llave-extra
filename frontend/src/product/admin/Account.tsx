import type { User } from '../api'

export function Account({ user }: { user: User }) {
  return <div className="admin-account-sections">
    <section className="admin-panel admin-account-profile" aria-labelledby="admin-account-profile">
      <h2 id="admin-account-profile">Perfil de administración</h2>
      <dl className="admin-details">
        <div><dt>Email</dt><dd>{user.email}</dd></div>
        <div><dt>Rol</dt><dd>Administrador</dd></div>
        <div><dt>Verificación</dt><dd><span className="admin-state-label" data-tone={user.email_verified ? 'positive' : 'attention'}>{user.email_verified ? 'Email verificado' : 'Email pendiente'}</span></dd></div>
      </dl>
      <div className="admin-actions"><button type="button" className="button button-dark" onClick={() => window.dispatchEvent(new Event('llave:logout'))}>Cerrar sesión</button></div>
    </section>
    <section className="admin-panel admin-account-technical" aria-labelledby="admin-account-technical">
      <h2 id="admin-account-technical">Acceso técnico</h2>
      <p>El panel de Django solicita su propio inicio de sesión.</p>
      <a className="admin-back" href="/admin/">Administración avanzada</a>
    </section>
  </div>
}
