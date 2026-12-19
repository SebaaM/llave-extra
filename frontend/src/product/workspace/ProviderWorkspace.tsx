import { useCallback, useState } from 'react'
import { api, ApiError } from '../api'
import type { Benefit } from '../api'
import { PrivatePhoto } from '../PrivatePhoto'
import { ProductLink } from '../navigation'
import { safeExternal } from '../catalog'
import { messageOf } from '../shared'
import { benefitPath, loadProvider, providerPath, stateLabel } from './data'
import { BusinessForm, BenefitForm } from './Forms'
import { useCurrent, useResource } from './hooks'
import { Empty, Feedback } from './UI'
import { WorkspaceQR } from './WorkspaceQR'
import { BenefitCommissionRate } from './BenefitCommissionRate'
import { OwnEnrollment } from '../admin/ProviderMembershipPlans'
import { OperationalDashboard } from './OperationalDashboard'

export function ProviderWorkspace({ section }: { section: string }) {
  const { data, loading, error, reload } = useResource(loadProvider)
  const [editing, setEditing] = useState<Benefit | 'new' | null>(null)
  const [commissionBenefit, setCommissionBenefit] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const [denied, setDenied] = useState(false)
  const [busy, setBusy] = useState('')
  const current = useCurrent()
  const deny = useCallback(() => setDenied(true), [])
  if (denied) return <Empty title="Tu espacio no está disponible" text="El acceso a este espacio ya no está habilitado. Actualizá para consultar tu autorización."><button className="button button-dark" onClick={() => { setDenied(false); reload() }}>Volver a intentar</button></Empty>
  if (loading) return <p role="status">Cargando tu negocio…</p>
  if (error) return <Empty title="No pudimos abrir tu negocio" text={error}><button className="button button-dark" onClick={reload}>Volver a intentar</button></Empty>
  if (!data?.provider) return <Empty title="Tu negocio está por llegar" text="Todavía no tenés un negocio asignado. Contactá al administrador de Llave Extra para comenzar." />
  const { provider, benefits } = data
  async function remove(benefit: Benefit) {
    if (!window.confirm(`¿Eliminar el borrador «${benefit.title}»?`)) return
    setBusy(benefit.id); setActionError(''); setNotice('')
    try { await api(benefitPath(provider!.id, benefit.id), { method: 'DELETE' }); if (current()) { setNotice('Borrador eliminado.'); reload() } }
    catch (failure) { if (current()) { setActionError(messageOf(failure)); if (failure instanceof ApiError && (failure.status === 401 || failure.status === 403)) setDenied(true) } }
    finally { if (current()) setBusy('') }
  }
  if (section === '/adhesion') return <OwnEnrollment key={provider.id} providerId={provider.id} />
  if (section === '/qr') return <WorkspaceQR kind="provider" credentialPath={`${providerPath(provider.id)}consumption-credential/`} />
  return <>
    <Feedback error={actionError} notice={notice} />
    {section === '' && <OperationalDashboard key={provider.id} role="provider" providerId={provider.id} onDenied={deny} />}
    {(section === '' || section === '/negocio') && <section className="workspace-panel workspace-business"><PrivatePhoto path={provider.image_url} alt={`Imagen de ${provider.name}`} onDenied={deny} /><div><span className="workspace-tag">{provider.category || 'NEGOCIO LOCAL'}</span><h2>{provider.name}</h2><p><span className={`workspace-badge ${provider.status === 'PUBLISHED' ? 'is-available' : ''}`}>{stateLabel(provider.status)}</span>{provider.demo && <span className="workspace-badge">Demostración</span>}</p><p>{provider.description || 'Completá tu ficha para presentar tu propuesta a la comunidad.'}</p>{provider.address && <p>{provider.address}</p>}{section === '' && <ProductLink className="button button-dark" href="/prestador/negocio">Editar información →</ProductLink>}{section === '/negocio' && <div className="workspace-actions">{safeExternal(provider.map_url) && <a href={safeExternal(provider.map_url)!} target="_blank" rel="noopener noreferrer">Ver mapa ↗</a>}{safeExternal(provider.website) && <a href={safeExternal(provider.website)!} target="_blank" rel="noopener noreferrer">Visitar sitio ↗</a>}</div>}</div></section>}
    {section === '/negocio' && <BusinessForm provider={provider} onReload={reload} onDenied={() => setDenied(true)} onSaved={() => { setNotice('La ficha de tu negocio se guardó.'); reload() }} />}
    {section === '/beneficios' && <>{editing ? <BenefitForm key={editing === 'new' ? 'new' : editing.id} providerId={provider.id} benefit={editing === 'new' ? undefined : editing} onDenied={() => setDenied(true)} onCancel={() => setEditing(null)} onSaved={saved => { setEditing(null); setNotice(saved.status === 'DRAFT' ? 'Beneficio guardado como borrador. Queda pendiente de revisión.' : 'Beneficio guardado.'); reload() }} /> : <><div className="workspace-section-heading"><div><h2>Las propuestas de tu negocio</h2><p>El administrador revisa y publica tus beneficios.</p></div><button className="button button-orange" onClick={() => { setEditing('new'); setNotice('') }}>+ Crear beneficio</button></div>{!benefits.length ? <Empty title="Tu próxima propuesta empieza acá" text="Creá el primer beneficio de tu negocio para enviarlo a revisión." /> : <div className="workspace-card-grid">{benefits.map(benefit => <article className="workspace-panel workspace-benefit" key={benefit.id}><PrivatePhoto path={benefit.image_url} alt={benefit.title} onDenied={deny} /><div className="workspace-card-content"><span className={`workspace-badge ${benefit.status === 'PUBLISHED' ? 'is-available' : ''}`}>{stateLabel(benefit.status)}</span><h3>{benefit.title}</h3><p>{benefit.description}</p>{benefit.conditions && <p className="workspace-muted">{benefit.conditions}</p>}<p className="workspace-muted">Desde {benefit.valid_from || 'sin límite'} · Hasta {benefit.valid_until || 'sin límite'}</p><div className="workspace-actions"><button className="button button-dark" onClick={() => setEditing(benefit)}>Editar</button><button className="button button-ghost" aria-expanded={commissionBenefit === benefit.id} onClick={() => setCommissionBenefit(value => value === benefit.id ? null : benefit.id)}>Comisión</button>{benefit.status === 'DRAFT' && <button className="button button-ghost" disabled={!!busy} onClick={() => void remove(benefit)}>{busy === benefit.id ? 'Eliminando…' : 'Eliminar borrador'}</button>}</div>{commissionBenefit === benefit.id && <BenefitCommissionRate key={benefit.id} title={benefit.title} path={`${benefitPath(provider.id, benefit.id).replace('/api/v1/provider/', '')}commission-rate/`} onDenied={deny} />}</div></article>)}</div>}</>}</>}
  </>
}
