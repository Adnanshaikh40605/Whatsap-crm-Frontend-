import { useEffect, useMemo, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Check, Copy, Send, X } from 'lucide-react'
import { campaignApi } from '../../lib/api'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../common'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import type { WhatsAppTemplate } from '../../types/bot'

interface Props {
  open: boolean
  onClose: () => void
  template: WhatsAppTemplate | null
  onSent?: () => void
}

function normalizePhone(raw: string) {
  return raw.replace(/[^\d+]/g, '').trim()
}

function bodyPlaceholderCount(body: string | undefined | null): number {
  if (!body) return 0
  const nums = [...String(body).matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1]))
  return nums.length ? Math.max(...nums) : 0
}

function extractSampleParams(template: WhatsAppTemplate): string[] {
  const examples = (template as WhatsAppTemplate & { examples?: Record<string, unknown> }).examples
  if (examples && typeof examples === 'object') {
    const bodyText = examples.body_text
    if (Array.isArray(bodyText) && bodyText.length > 0) {
      if (Array.isArray(bodyText[0])) return (bodyText[0] as unknown[]).map(String)
      return bodyText.filter((v) => typeof v !== 'object').map(String)
    }
  }
  if (Array.isArray(template.variables) && template.variables.length > 0) {
    return template.variables.map(String)
  }
  return []
}

function buildInitialBodyParams(template: WhatsAppTemplate): string[] {
  const expected = bodyPlaceholderCount(template.body)
  const samples = extractSampleParams(template)
  if (expected <= 0) return samples
  const filled: string[] = []
  for (let i = 0; i < expected; i += 1) {
    const sample = samples[i]?.trim()
    filled.push(sample || `Sample ${i + 1}`)
  }
  return filled
}

export function TemplateTestSendDrawer({ open, onClose, template, onSent }: Props) {
  const { user, organization } = useAuth()
  const toast = useToast()
  const [username, setUsername] = useState('')
  const [phone, setPhone] = useState('')
  const [phoneError, setPhoneError] = useState('')
  const [copied, setCopied] = useState(false)
  const [bodyParams, setBodyParams] = useState<string[]>([])

  useEffect(() => {
    if (!open || !template) return
    setUsername(user?.username || organization?.name || '')
    setPhone('')
    setPhoneError('')
    setCopied(false)
    setBodyParams(buildInitialBodyParams(template))
  }, [open, template, user?.username, organization?.name])

  const expectedCount = useMemo(
    () => (template ? bodyPlaceholderCount(template.body) : 0),
    [template],
  )

  const payload = useMemo(() => {
    if (!template) return null
    return {
      templateName: template.name,
      language: template.language,
      category: template.category,
      destination: normalizePhone(phone) || '<whatsapp_number>',
      userName: username || '<username>',
      organization: organization?.name || '',
      templateParams: bodyParams,
      metaTemplateId: template.whatsapp_template_id || null,
    }
  }, [template, phone, username, organization?.name, bodyParams])

  const payloadJson = useMemo(
    () => (payload ? JSON.stringify(payload, null, 2) : ''),
    [payload],
  )

  const testMutation = useMutation({
    mutationFn: () => {
      if (!template) throw new Error('No template')
      const params = expectedCount > 0
        ? bodyParams.slice(0, expectedCount).map((v, i) => (v?.trim() ? v.trim() : `Sample ${i + 1}`))
        : bodyParams
      return campaignApi.sendTestTemplate(template.id, {
        phone: normalizePhone(phone),
        body_params: params,
      })
    },
    onSuccess: () => {
      toast.success(`Test message sent to ${normalizePhone(phone)}`)
      onSent?.()
      onClose()
    },
    onError: (err: { response?: { data?: { message?: string; error?: unknown } } }) => {
      const data = err.response?.data
      const msg = typeof data?.message === 'string'
        ? data.message
        : typeof data?.error === 'string'
          ? data.error
          : 'Failed to send test message'
      toast.error(msg)
    },
  })

  if (!open || !template) return null

  const isApproved = template.status === 'approved'
    || String(template.meta_status || '').toUpperCase() === 'APPROVED'

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(payloadJson)
      setCopied(true)
      toast.success('Payload copied')
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Could not copy')
    }
  }

  const handleSend = () => {
    const cleaned = normalizePhone(phone)
    if (!cleaned || cleaned.replace(/\D/g, '').length < 10) {
      setPhoneError('Enter a valid WhatsApp number with country code (e.g. 919372792693)')
      return
    }
    setPhoneError('')
    if (!isApproved) {
      toast.error('Template must be approved before sending a test')
      return
    }
    if (expectedCount > 0 && bodyParams.length < expectedCount) {
      toast.error(`This template needs ${expectedCount} variable values ({{1}}…{{${expectedCount}}})`)
      return
    }
    testMutation.mutate()
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="presentation">
      <button
        type="button"
        className="absolute inset-0 bg-black/40"
        aria-label="Close test send panel"
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="test-send-title"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l shadow-2xl animate-fade-in"
        style={{
          background: 'var(--bg-card, #fff)',
          borderColor: 'var(--border)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <header
          className="flex shrink-0 items-center justify-between border-b px-5 py-4"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <h2 id="test-send-title" className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
              Test Send
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
              Send <span className="font-semibold">{template.name}</span> to any WhatsApp number
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 hover:bg-black/5" aria-label="Close">
            <X className="h-5 w-5" style={{ color: 'var(--text-muted)' }} />
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <Input
            label="Your name (optional)"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username"
          />
          <div>
            <Input
              label="WhatsApp number *"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="919372792693"
            />
            {phoneError && <p className="mt-1 text-xs text-red-600">{phoneError}</p>}
          </div>

          {expectedCount > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                Template variables ({expectedCount})
              </p>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Meta requires one value for each {'{{n}}'} in the body. Empty fields use Sample 1, Sample 2, …
              </p>
              {Array.from({ length: expectedCount }, (_, index) => (
                <Input
                  key={`var-${index}`}
                  label={`{{${index + 1}}}`}
                  value={bodyParams[index] || ''}
                  onChange={(e) => {
                    const next = [...bodyParams]
                    while (next.length < expectedCount) next.push('')
                    next[index] = e.target.value
                    setBodyParams(next)
                  }}
                  placeholder={`Sample ${index + 1}`}
                />
              ))}
            </div>
          )}

          <div
            className="rounded-xl border p-3"
            style={{ borderColor: 'var(--border)', background: 'var(--bg-muted, #f8fafc)' }}
          >
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>Payload preview</p>
              <button type="button" onClick={handleCopy} className="flex items-center gap-1 text-xs font-semibold text-brand-600">
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="max-h-48 overflow-auto text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {payloadJson}
            </pre>
          </div>
        </div>

        <footer className="shrink-0 border-t px-5 py-4" style={{ borderColor: 'var(--border)' }}>
          <Button className="w-full" loading={testMutation.isPending} onClick={handleSend}>
            <Send className="h-4 w-4" /> Send test message
          </Button>
        </footer>
      </aside>
    </div>
  )
}
