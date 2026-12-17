import { useEffect, useState } from 'react'
import { Download, FileText, Play } from 'lucide-react'
import { fetchMessageMedia } from '../services/data/whatsappRepository'

// Foto, figurinha e áudio abrem sozinhos; vídeo e documento só quando a pessoa pede (são maiores).
const AUTO_LOAD = new Set(['image', 'sticker', 'audio', 'voice'])

export function WhatsAppMessageMedia({ message }) {
  const type = String(message.type || '').toLowerCase()
  const [url, setUrl] = useState('')
  const [state, setState] = useState(AUTO_LOAD.has(type) ? 'loading' : 'idle')
  const [error, setError] = useState('')

  const load = () => {
    setState('loading'); setError('')
    return fetchMessageMedia(message.id)
      .then(objectUrl => { setUrl(objectUrl); setState('ready'); return objectUrl })
      .catch(cause => { setError(cause.message || 'Não foi possível abrir a mídia.'); setState('error'); return '' })
  }

  useEffect(() => {
    if (!AUTO_LOAD.has(type)) return undefined
    let active = true
    fetchMessageMedia(message.id)
      .then(objectUrl => { if (active) { setUrl(objectUrl); setState('ready') } })
      .catch(cause => { if (active) { setError(cause.message || 'Não foi possível abrir a mídia.'); setState('error') } })
    return () => { active = false }
  }, [message.id, type])

  if (state === 'error') return <div className="message-media message-media-error"><small>{error}</small><button type="button" onClick={load}>Tentar de novo</button></div>
  if (state === 'loading') return <div className="message-media message-media-loading">Carregando {type === 'image' ? 'foto' : type === 'sticker' ? 'figurinha' : type === 'video' ? 'vídeo' : type === 'document' ? 'documento' : 'áudio'}…</div>

  if (type === 'image' || type === 'sticker') return url ? <a className={`message-media message-media-${type}`} href={url} target="_blank" rel="noreferrer"><img src={url} alt={message.text || (type === 'sticker' ? 'Figurinha' : 'Foto recebida')} loading="lazy"/></a> : null
  if (type === 'audio' || type === 'voice') return url ? <audio className="message-media message-media-audio" controls preload="metadata" src={url}/> : null
  if (type === 'video') return url
    ? <video className="message-media message-media-video" controls preload="metadata" src={url}/>
    : <button type="button" className="message-media message-media-action" onClick={load}><Play size={15}/>Carregar vídeo</button>
  if (type === 'document') {
    const filename = message.media?.filename || 'documento'
    const open = async () => {
      const objectUrl = url || await load()
      if (!objectUrl) return
      const link = document.createElement('a')
      link.href = objectUrl; link.download = filename; link.target = '_blank'; link.rel = 'noreferrer'
      link.click()
    }
    return <button type="button" className="message-media message-media-action" onClick={open}>{url ? <Download size={15}/> : <FileText size={15}/>}{filename}</button>
  }
  return null
}
