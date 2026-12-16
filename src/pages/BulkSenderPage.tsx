import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { campaignApi } from '../lib/api'
import { fetchAllCampaignTemplates } from '../lib/templateList'
import { getTemplateStatusGroup } from '../lib/templateList'
import { bodyPlaceholders, cleanIndianNumbers } from '../lib/bulkNumbers'
import { useAuth } from '../context/AuthContext'
import type { WhatsAppTemplate } from '../types/bot'

interface MediaAsset {
  id: string
  name: string
  asset_type: string
  file_url: string
}

interface BulkResult {
  phone: string
  status: string
  message_id: string
  error: string
}

interface BulkBatch {
  id: string
  batchName: string
  templateName: string
  status: string
  isTest: boolean
  validCount: number
  sentCount: number
  failedCount: number
  skippedCount: number
  queuedCount: number
  deliveredCount: number
  lastError: string
  campaignId: string
  createdAt: string
  results: BulkResult[]
}

function unwrap<T>(payload: unknown): T {
  const body = payload as { data?: T }
  return (body?.data ?? payload) as T
}

function headerFormat(template?: WhatsAppTemplate | null) {
  const header = template?.header as { format?: string; type?: string; text?: string } | undefined
  return String(header?.format || header?.type || '').toUpperCase()
}

function buttonLabel(raw: unknown) {
  const btn = raw as { type?: string; text?: string }
  const type = String(btn.type || '').toUpperCase()
  if (type === 'URL') return `URL · ${btn.text || 'Open'}`
  if (type === 'PHONE_NUMBER') return `Call · ${btn.text || 'Call'}`
  return `Quick Reply · ${btn.text || 'Reply'}`
}

function formatBulkPhone(phone: string) {
  const digits = String(phone || '').replace(/\D/g, '')
  const ten = digits.length >= 10 ? digits.slice(-10) : digits
  if (ten.length === 10) return `+91 ${ten.slice(0, 5)} ${ten.slice(5)}`
  return phone || '—'
}

function shortBulkError(raw: string | undefined, fallback = '') {
  const text = String(raw || '').trim()
  if (!text) return fallback
  try {
    const parsed = JSON.parse(text.replace(/'/g, '"'))
    const first = Array.isArray(parsed) ? parsed[0] : parsed
    if (first && typeof first === 'object') {
      const code = first.code ?? first.error_code
      const title = first.title || first.message || first.error_data?.details || ''
      if (code && title) return `${code}: ${String(title).slice(0, 80)}`
      if (title) return String(title).slice(0, 100)
      if (code) return `Error ${code}`
    }
  } catch {
    const codeMatch = text.match(/['"]?code['"]?\s*[:=]\s*['"]?(\d+)/i)
    const titleMatch = text.match(/['"]?title['"]?\s*[:=]\s*['"]([^'"]+)/i)
    if (codeMatch && titleMatch) return `${codeMatch[1]}: ${titleMatch[1].slice(0, 80)}`
    if (codeMatch) return `Error ${codeMatch[1]}`
  }
  return text.length > 100 ? `${text.slice(0, 97)}…` : text
}

const SUCCESS_STATUSES = new Set(['accepted', 'sent', 'delivered', 'read'])
const FAILED_STATUSES = new Set(['failed', 'skipped'])

export function BulkSenderPage() {
  const { organization } = useAuth()
  const queryClient = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const mediaFileRef = useRef<HTMLInputElement>(null)

  const [numbers, setNumbers] = useState('')
  const [cleaned, setCleaned] = useState(() => cleanIndianNumbers(''))
  const [templateId, setTemplateId] = useState('')
  const [language, setLanguage] = useState('')
  const [bodyValues, setBodyValues] = useState<Record<number, string>>({})
  const [headerValues, setHeaderValues] = useState<Record<number, string>>({})
  const [buttonValues, setButtonValues] = useState<Record<string, string>>({})
  const [mediaUrl, setMediaUrl] = useState('')
  const [filename, setFilename] = useState('')
  const [mediaAssetId, setMediaAssetId] = useState('')
  const [batchName, setBatchName] = useState('')
  const [sourceTag, setSourceTag] = useState('bulk-sender')
  const [delayMs, setDelayMs] = useState(400)
  const [sendTestFirst, setSendTestFirst] = useState(false)
  const [testNumber, setTestNumber] = useState('')
  const [error, setError] = useState('')
  const [batchId, setBatchId] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)

  const templatesQuery = useQuery({
    queryKey: ['bulk-templates', organization?.id],
    queryFn: fetchAllCampaignTemplates,
  })
  const mediaQuery = useQuery({
    queryKey: ['media-assets', organization?.id],
    queryFn: () => campaignApi.media().then((r) => {
      const data = r.data.results ?? r.data.data ?? r.data
      return (Array.isArray(data) ? data : []) as MediaAsset[]
    }),
  })
  const historyQuery = useQuery({
    queryKey: ['bulk-history', organization?.id],
    queryFn: () => campaignApi.bulkList().then((r) => unwrap<BulkBatch[]>(r.data)),
  })
  const batchQuery = useQuery({
    queryKey: ['bulk-batch', batchId],
    enabled: Boolean(batchId),
    queryFn: () => campaignApi.bulkDetail(batchId).then((r) => {
      const detail = unwrap<BulkBatch>(r.data)
      if (detail.status === 'completed' || detail.status === 'stopped') {
        queryClient.invalidateQueries({ queryKey: ['bulk-history'] })
      }
      return detail
    }),
    refetchInterval: (query) => {
      const status = query.state.data?.status
      return status === 'running' || status === 'paused' ? 1500 : false
    },
  })

  const approved = useMemo(
    () => (templatesQuery.data ?? []).filter((t) => getTemplateStatusGroup(t) === 'approved'),
    [templatesQuery.data],
  )
  const names = useMemo(() => [...new Set(approved.map((t) => t.name))], [approved])
  const selectedName = approved.find((t) => t.id === templateId)?.name || names[0] || ''
  const languages = approved.filter((t) => t.name === selectedName)
  const selected = approved.find((t) => t.id === templateId)
    || languages.find((t) => t.language === language)
    || languages[0]
    || null

  const format = headerFormat(selected)
  const needsMedia = ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(format)
  const placeholders = bodyPlaceholders(selected?.body || '')
  const headerPlaceholders = bodyPlaceholders(String((selected?.header as { text?: string } | undefined)?.text || ''))
  const selectedAsset = (mediaQuery.data ?? []).find((asset) => asset.id === mediaAssetId)
  const previewUrl = mediaUrl || selectedAsset?.file_url || ''
  const apiLive = Boolean(organization?.whatsapp_connected || organization?.whatsapp_phone_number_id)
  const batch = batchQuery.data
  const mediaReady = !needsMedia || Boolean(mediaUrl.trim() || mediaAssetId || selected?.media_asset)
  const varsReady = placeholders.every((n) => (bodyValues[n] || '').trim())
  const dynamicButtonsReady = (selected?.buttons || []).every((raw, index) => {
    const btn = raw as { type?: string; url?: string }
    if (String(btn.type || '').toUpperCase() !== 'URL' || !String(btn.url || '').includes('{{')) return true
    return Boolean((buttonValues[String(index)] || '').trim())
  })
  const testPassed = [batch, ...(historyQuery.data ?? [])].some((item) => (
    Boolean(item)
    && item!.isTest
    && item!.status === 'completed'
    && item!.sentCount > 0
    && item!.templateName === selected?.name
  ))
  const canSend = cleaned.validCount > 0 && Boolean(selected) && mediaReady && varsReady && dynamicButtonsReady && apiLive

  const applyClean = (text: string, rewrite = true) => {
    const result = cleanIndianNumbers(text)
    setCleaned(result)
    if (rewrite) setNumbers(result.cleanedText)
    return result
  }

  const sync = useMutation({
    mutationFn: () => campaignApi.syncTemplates(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['bulk-templates'] }),
  })

  const uploadMedia = useMutation({
    mutationFn: (file: File) => {
      const payload = new FormData()
      payload.append('name', filename || file.name)
      const kind = format === 'VIDEO' ? 'video' : format === 'DOCUMENT' ? 'document' : 'image'
      payload.append('asset_type', kind)
      payload.append('file', file)
      return campaignApi.uploadMedia(payload)
    },
    onSuccess: (response) => {
      const asset = unwrap<MediaAsset>(response.data)
      setMediaAssetId(asset.id)
      if (asset.file_url) setMediaUrl('')
      queryClient.invalidateQueries({ queryKey: ['media-assets'] })
    },
    onError: () => setError('Media upload failed.'),
  })

  const startSend = useMutation({
    mutationFn: (testOnly: boolean) => campaignApi.bulkSend({
      batchName: batchName.trim() || (testOnly ? `test_${selected?.name || 'bulk'}` : ''),
      templateId: selected?.id,
      templateName: selected?.name,
      language: selected?.language || language,
      numbersText: cleaned.cleanedText || numbers,
      bodyParams: placeholders.map((n) => bodyValues[n] || ''),
      headerParams: headerPlaceholders.map((n) => headerValues[n] || ''),
      buttonParams: buttonValues,
      headerMedia: {
        type: format,
        url: mediaUrl.trim(),
        filename: filename.trim(),
        mediaAssetId,
      },
      sourceTag,
      delayMs,
      testOnly,
      testNumber,
    }),
    onSuccess: (response) => {
      const created = unwrap<BulkBatch>(response.data)
      setBatchId(created.id)
      setError('')
      setConfirmOpen(false)
      queryClient.invalidateQueries({ queryKey: ['bulk-history'] })
      queryClient.invalidateQueries({ queryKey: ['campaigns'] })
    },
    onError: (err: unknown) => {
      const data = (err as { response?: { data?: { message?: string; error?: unknown } } })?.response?.data
      setError(data?.message || 'Could not start the bulk send.')
      setConfirmOpen(false)
    },
  })

  const control = useMutation({
    mutationFn: (action: 'pause' | 'resume' | 'stop') => {
      if (action === 'pause') return campaignApi.bulkPause(batchId)
      if (action === 'resume') return campaignApi.bulkResume(batchId)
      return campaignApi.bulkStop(batchId)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bulk-batch', batchId] })
      queryClient.invalidateQueries({ queryKey: ['bulk-history'] })
    },
    onError: (err: unknown) => {
      const data = (err as { response?: { data?: { message?: string } } })?.response?.data
      setError(data?.message || 'Could not update this batch.')
    },
  })

  const onImport = async (file: File) => {
    setError('')
    const name = file.name.toLowerCase()
    if (name.endsWith('.xlsx')) {
      const payload = new FormData()
      payload.append('file', file)
      payload.append('numbersText', numbers)
      try {
        const response = await campaignApi.bulkValidate(payload)
        const result = unwrap<{ cleanedText: string; validCount: number; duplicateRemoved: number; invalidRemoved: number; totalInput: number; valid: string[]; display: string[] }>(response.data)
        setNumbers(result.cleanedText)
        setCleaned({
          valid: result.valid,
          display: result.display,
          validCount: result.validCount,
          duplicateRemoved: result.duplicateRemoved,
          invalidRemoved: result.invalidRemoved,
          totalInput: result.totalInput,
          cleanedText: result.cleanedText,
        })
      } catch {
        setError('Could not read that Excel file.')
      }
      return
    }
    const text = await file.text()
    applyClean(`${numbers}\n${text}`)
  }

  const failedRows = useMemo(
    () => (batch?.results || []).filter((row) => FAILED_STATUSES.has(String(row.status || '').toLowerCase())),
    [batch?.results],
  )

  const successRows = useMemo(
    () => (batch?.results || []).filter((row) => SUCCESS_STATUSES.has(String(row.status || '').toLowerCase())),
    [batch?.results],
  )

  const failedPhonesText = useMemo(
    () => failedRows.map((row) => row.phone).filter(Boolean).join('\n'),
    [failedRows],
  )

  const successPhonesText = useMemo(
    () => successRows.map((row) => row.phone).filter(Boolean).join('\n'),
    [successRows],
  )

  const loadPhonesForResend = (text: string, label: string) => {
    if (!text) {
      setError(`No ${label} numbers in this batch.`)
      return
    }
    setError('')
    setNumbers(text)
    setCleaned(cleanIndianNumbers(text))
    const base = batch?.batchName || 'bulk'
    setBatchName(`${base}_retry_${label}`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const copyPhoneList = async (text: string, label: string) => {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      setError(`Could not copy ${label} numbers.`)
    }
  }

  const downloadFailed = async () => {
    if (!batchId) return
    const response = await campaignApi.bulkFailedCsv(batchId)
    const url = URL.createObjectURL(response.data)
    const link = document.createElement('a')
    link.href = url
    link.download = `${batch?.batchName || 'bulk'}-failed.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const downloadPhoneList = (text: string, suffix: string) => {
    if (!text) return
    const blob = new Blob([`phone\n${text.split('\n').join('\n')}\n`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${batch?.batchName || 'bulk'}-${suffix}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const requestStart = () => {
    setError('')
    if (!batchName.trim()) {
      setError('Campaign name is required.')
      return
    }
    if (!apiLive) {
      setError('WhatsApp API is not LIVE for this workspace.')
      return
    }
    if (sendTestFirst && !testPassed) {
      setError('Enter a test number and press Send test first. Bulk send unlocks after the test is sent.')
      return
    }
    setConfirmOpen(true)
  }

  const previewBody = (selected?.body || '').replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => bodyValues[Number(n)] || `{{${n}}}`)

  return (
    <div className="-mx-1 min-h-[calc(100vh-6rem)] rounded-2xl bg-[#e7f6ef] p-3 sm:p-4">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#12352c]">Bulk Sender</h1>
          <p className="mt-1 text-sm text-[#3d5c52]">Choose an approved template, add numbers, attach media if needed, then send in bulk.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${apiLive ? 'bg-[#128c7e] text-white' : 'bg-white text-[#9a3412]'}`}>
            {apiLive ? 'WhatsApp API LIVE' : 'WhatsApp API not configured'}
          </span>
          <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#146c54]">
            {selected ? `${selected.name} · ${selected.status}` : 'No template selected'}
          </span>
        </div>
      </div>

      {error && <div className="mb-3 rounded-xl bg-white px-4 py-3 text-sm text-red-700">{error}</div>}
      {batch?.lastError && <div className="mb-3 rounded-xl bg-white px-4 py-3 text-sm text-red-700">{batch.lastError}</div>}

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="mb-2 flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#12352c] text-sm font-bold text-white">1</span>
            <h2 className="font-semibold text-[#12352c]">Phone numbers</h2>
          </div>
          <p className="mb-3 text-xs leading-5 text-[#5b726a]">
            Paste any format. We keep only valid Indian mobiles: 10 digits starting with 6–9. Duplicates and invalid entries are removed automatically.
          </p>
          <textarea
            value={numbers}
            onChange={(e) => {
              setNumbers(e.target.value)
              setCleaned(cleanIndianNumbers(e.target.value))
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text')
              if (!pasted) return
              e.preventDefault()
              const next = `${numbers}${numbers ? '\n' : ''}${pasted}`
              applyClean(next)
            }}
            onBlur={() => applyClean(numbers)}
            className="h-72 w-full resize-y rounded-xl border border-[#d5e6de] bg-[#fbfefc] p-3 text-sm outline-none focus:border-[#128c7e]"
            placeholder="Paste numbers from Excel, WhatsApp, or CSV"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.txt,.xlsx"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void onImport(file)
                e.target.value = ''
              }}
            />
            <button type="button" className="rounded-lg border border-[#d5e6de] px-3 py-1.5 text-xs font-semibold" onClick={() => fileRef.current?.click()}>
              Upload CSV, TXT, or Excel
            </button>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs">
            <span className="font-semibold text-[#146c54]">{cleaned.validCount} valid number{cleaned.validCount === 1 ? '' : 's'}</span>
            <span className="flex gap-3">
              <button type="button" className="font-semibold text-[#c2410c]" onClick={() => applyClean(numbers)}>Clean now</button>
              <button type="button" className="font-semibold text-[#5b726a]" onClick={() => { setNumbers(''); setCleaned(cleanIndianNumbers('')) }}>Clear</button>
            </span>
          </div>
          <p className="mt-1 text-xs text-[#5b726a]">
            {cleaned.duplicateRemoved} duplicate removed · {cleaned.invalidRemoved} invalid removed
          </p>
          <p className="mt-1 text-xs text-[#5b726a]">{cleaned.validCount ? 'Numbers will be sent as +91 followed by the 10-digit mobile.' : 'All numbers look valid.'}</p>
        </section>

        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#12352c] text-sm font-bold text-white">2</span>
              <h2 className="font-semibold text-[#12352c]">Template and media</h2>
            </div>
            <button type="button" className="text-xs font-semibold text-[#128c7e]" onClick={() => sync.mutate()} disabled={sync.isPending}>
              {sync.isPending ? 'Syncing…' : 'Sync / Refresh templates'}
            </button>
          </div>

          {!approved.length ? (
            <div className="rounded-xl bg-[#f4fbf7] p-4 text-sm text-[#3d5c52]">
              No approved templates in this workspace.{' '}
              <Link className="font-semibold text-[#128c7e]" to="/whatsapp-crm/templates/new">Create template</Link>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#3d5c52]">Template name</label>
              <select
                className="h-10 w-full rounded-lg border border-[#d5e6de] px-2 text-sm"
                value={selectedName}
                onChange={(e) => {
                  const next = approved.find((t) => t.name === e.target.value)
                  if (next) {
                    setTemplateId(next.id)
                    setLanguage(next.language)
                    setBodyValues({})
                    setMediaAssetId('')
                  }
                }}
              >
                {names.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-[#3d5c52]">Language</label>
                  <select
                    className="mt-1 h-10 w-full rounded-lg border border-[#d5e6de] px-2 text-sm"
                    value={selected?.language || language}
                    onChange={(e) => {
                      const next = languages.find((t) => t.language === e.target.value)
                      if (next) setTemplateId(next.id)
                      setLanguage(e.target.value)
                    }}
                  >
                    {languages.map((t) => <option key={t.id} value={t.language}>{t.language}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3d5c52]">Category</label>
                  <input readOnly value={selected?.category || ''} className="mt-1 h-10 w-full rounded-lg border border-[#d5e6de] bg-[#f7fbf9] px-2 text-sm capitalize" />
                </div>
              </div>
            </div>
          )}

          {selected && selected.status !== 'approved' && getTemplateStatusGroup(selected) !== 'approved' && (
            <p className="mt-2 text-sm text-red-700">This template is not approved yet.</p>
          )}

          {placeholders.length > 0 && (
            <div className="mt-3 space-y-2">
              {placeholders.map((n) => (
                <input
                  key={n}
                  value={bodyValues[n] || ''}
                  onChange={(e) => setBodyValues((prev) => ({ ...prev, [n]: e.target.value }))}
                  placeholder={`Variable {{${n}}}`}
                  className="h-10 w-full rounded-lg border border-[#d5e6de] px-2 text-sm"
                />
              ))}
              <p className="text-[11px] leading-4 text-[#5b726a]">
                Whatever you type here is sent to every number in the list. For a greeting name, use a general word:
              </p>
              <div className="flex gap-2">
                {['Customer', 'Sir/Madam'].map((word) => (
                  <button
                    key={word}
                    type="button"
                    className="rounded-full border border-[#9fcfbf] bg-white px-3 py-1 text-xs font-semibold text-[#146c54]"
                    onClick={() => setBodyValues((prev) => ({ ...prev, [placeholders[0]]: word }))}
                  >
                    {word}
                  </button>
                ))}
              </div>
            </div>
          )}
          {headerPlaceholders.length > 0 && (
            <div className="mt-2 space-y-2">
              {headerPlaceholders.map((n) => (
                <input
                  key={`h${n}`}
                  value={headerValues[n] || ''}
                  onChange={(e) => setHeaderValues((prev) => ({ ...prev, [n]: e.target.value }))}
                  placeholder={`Header variable {{${n}}}`}
                  className="h-10 w-full rounded-lg border border-[#d5e6de] px-2 text-sm"
                />
              ))}
            </div>
          )}

          {(selected?.buttons as unknown[] | undefined)?.map((raw, index) => {
            const btn = raw as { type?: string; url?: string }
            if (String(btn.type || '').toUpperCase() !== 'URL' || !String(btn.url || '').includes('{{')) return null
            return (
              <input
                key={`btn-${index}`}
                value={buttonValues[String(index)] || ''}
                onChange={(e) => setButtonValues((prev) => ({ ...prev, [String(index)]: e.target.value }))}
                placeholder="Dynamic URL button value"
                className="mt-2 h-10 w-full rounded-lg border border-[#d5e6de] px-2 text-sm"
              />
            )
          })}

          {needsMedia && (
            <div className="mt-3 rounded-xl border border-[#9fcfbf] bg-[#f4fbf8] p-3">
              <p className="text-sm font-semibold text-[#12352c]">Header {format.toLowerCase()} <span className="text-red-600">*</span></p>
              <p className="mb-2 text-[11px] leading-4 text-[#5b726a]">
                This template needs a {format.toLowerCase()}. Upload it here, pick one from the Media Library, or paste a public link.
              </p>
              <input
                ref={mediaFileRef}
                type="file"
                className="hidden"
                accept={format === 'VIDEO' ? 'video/*' : format === 'DOCUMENT' ? '.pdf,.doc,.docx' : 'image/*'}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) uploadMedia.mutate(file)
                  e.target.value = ''
                }}
              />
              {previewUrl && format === 'IMAGE' ? (
                <div className="mb-2 flex items-center gap-3 rounded-lg border border-[#d5e6de] bg-white p-2">
                  <img src={previewUrl} alt="Selected header" className="h-16 w-16 rounded object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#12352c]">{selectedAsset?.name || 'Image from link'}</p>
                    <p className="text-[11px] text-[#146c54]">Image ready</p>
                  </div>
                  <button
                    type="button"
                    className="rounded-lg border border-red-200 px-2 py-1 text-xs font-semibold text-red-700"
                    onClick={() => { setMediaAssetId(''); setMediaUrl('') }}
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="mb-2 flex w-full flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#9fcfbf] bg-white py-5 text-sm font-semibold text-[#146c54] hover:bg-[#eef8f3]"
                  onClick={() => mediaFileRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    const file = e.dataTransfer.files?.[0]
                    if (file) uploadMedia.mutate(file)
                  }}
                >
                  {uploadMedia.isPending ? 'Uploading…' : `Drag and drop a ${format.toLowerCase()} here, or click to upload`}
                  <span className="mt-1 text-[11px] font-normal text-[#5b726a]">
                    {format === 'IMAGE' ? 'JPG or PNG, up to 5 MB' : format === 'VIDEO' ? 'MP4, up to 16 MB' : 'PDF, up to 100 MB'}
                  </span>
                </button>
              )}
              {previewUrl && (
                <button
                  type="button"
                  className="mb-2 w-full rounded-lg border border-[#9fcfbf] bg-white py-1.5 text-xs font-semibold text-[#146c54]"
                  onClick={() => mediaFileRef.current?.click()}
                >
                  {uploadMedia.isPending ? 'Uploading…' : `Upload a different ${format.toLowerCase()}`}
                </button>
              )}
              <label className="block text-[11px] font-semibold text-[#3d5c52]">Or choose from Media Library</label>
              <select
                value={mediaAssetId}
                onChange={(e) => { setMediaAssetId(e.target.value); if (e.target.value) setMediaUrl('') }}
                className="mb-2 mt-1 h-10 w-full rounded-lg border border-[#d5e6de] bg-white px-2 text-sm"
              >
                <option value="">Select from library</option>
                {(mediaQuery.data ?? [])
                  .filter((asset) => {
                    if (format === 'IMAGE') return asset.asset_type === 'image'
                    if (format === 'VIDEO') return asset.asset_type === 'video'
                    return asset.asset_type === 'document' || asset.asset_type === 'pdf'
                  })
                  .map((asset) => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
              </select>
              <label className="block text-[11px] font-semibold text-[#3d5c52]">Or paste a public image link (https://)</label>
              <input
                value={mediaUrl}
                onChange={(e) => { setMediaUrl(e.target.value); if (e.target.value) setMediaAssetId('') }}
                placeholder="https://example.com/offer.jpg"
                className="mt-1 h-10 w-full rounded-lg border border-[#d5e6de] bg-white px-2 text-sm"
              />
              {format === 'DOCUMENT' && (
                <input
                  value={filename}
                  onChange={(e) => setFilename(e.target.value)}
                  placeholder="Filename shown in WhatsApp (optional)"
                  className="mt-2 h-10 w-full rounded-lg border border-[#d5e6de] bg-white px-2 text-sm"
                />
              )}
            </div>
          )}

          {selected && (
            <div className="mt-3 overflow-hidden rounded-xl border border-[#d5e6de] bg-[#efeae2]">
              <div className="bg-[#075e54] px-3 py-2 text-xs font-semibold text-white">WhatsApp preview</div>
              <div className="p-3">
                <div className="max-w-[260px] rounded-lg bg-white p-2 text-sm shadow-sm">
                  {format === 'TEXT' && <p className="mb-1 font-semibold">{String((selected.header as { text?: string })?.text || '')}</p>}
                  {needsMedia && previewUrl && format === 'IMAGE' && <img src={previewUrl} alt="Header preview" className="mb-2 max-h-48 w-full rounded object-cover" />}
                  {needsMedia && previewUrl && format === 'VIDEO' && <video src={previewUrl} controls className="mb-2 max-h-48 w-full rounded" />}
                  {needsMedia && format === 'DOCUMENT' && <p className="mb-2 rounded bg-[#f3f4f6] px-2 py-3 text-xs">{filename || 'Document'}</p>}
                  {needsMedia && !previewUrl && <p className="mb-2 text-xs text-[#5b726a]">Header {format.toLowerCase()} preview appears after media is selected.</p>}
                  <p className="whitespace-pre-wrap text-[13px] leading-5 text-[#111]">{previewBody}</p>
                  {selected.footer && <p className="mt-1 text-[11px] text-[#667781]">{selected.footer}</p>}
                  <div className="mt-2 space-y-1">
                    {(selected.buttons || []).map((btn, index) => (
                      <div key={index} className="border-t border-[#eee] pt-1 text-center text-xs font-semibold text-[#027eb5]">{buttonLabel(btn)}</div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="mb-2 flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#12352c] text-sm font-bold text-white">3</span>
            <h2 className="font-semibold text-[#12352c]">Send campaign</h2>
          </div>
          <p className="mb-3 text-xs leading-5 text-[#5b726a]">Uses this workspace WhatsApp API connection and the selected approved template.</p>
          <label className="text-xs font-semibold text-[#3d5c52]">Campaign name</label>
          <input value={batchName} onChange={(e) => setBatchName(e.target.value)} placeholder="pest_500_bulk_2026_12_10" className="mt-1 mb-2 h-10 w-full rounded-lg border border-[#d5e6de] px-2 text-sm" />
          <label className="text-xs font-semibold text-[#3d5c52]">Tag / source (optional)</label>
          <input value={sourceTag} onChange={(e) => setSourceTag(e.target.value)} placeholder="bulk-sender" className="mt-1 mb-2 h-10 w-full rounded-lg border border-[#d5e6de] px-2 text-sm" />
          <label className="text-xs font-semibold text-[#3d5c52]">Delay between messages (ms)</label>
          <input type="number" min={0} max={10000} value={delayMs} onChange={(e) => setDelayMs(Number(e.target.value) || 0)} className="mt-1 mb-2 h-10 w-full rounded-lg border border-[#d5e6de] px-2 text-sm" />
          <label className="text-xs font-semibold text-[#3d5c52]">Test number</label>
          <input
            value={testNumber}
            onChange={(e) => setTestNumber(e.target.value)}
            placeholder="9372792693"
            inputMode="tel"
            className="mt-1 mb-1 h-10 w-full rounded-lg border border-[#d5e6de] px-2 text-sm"
          />
          <p className="mb-2 text-[11px] leading-4 text-[#5b726a]">
            Enter one number and press <b>Send test</b> to check this template before the full list. Only this number receives the test.
          </p>
          <label className="mb-2 flex items-center gap-2 text-sm text-[#12352c]">
            <input type="checkbox" checked={sendTestFirst} onChange={(e) => setSendTestFirst(e.target.checked)} />
            Require a successful test before bulk send
          </label>
          {testPassed && <p className="mb-2 text-xs font-semibold text-[#146c54]">Test sent. You can start the bulk send.</p>}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!selected || !testNumber.trim() || startSend.isPending || !mediaReady}
              onClick={() => {
                if (!batchName.trim()) setBatchName(`test_${selected?.name || 'bulk'}`)
                startSend.mutate(true)
              }}
              className="rounded-lg border border-[#128c7e] py-2 text-sm font-semibold text-[#128c7e] disabled:opacity-40"
            >
              Send test
            </button>
            <button
              type="button"
              disabled={!canSend || startSend.isPending || !batchName.trim()}
              onClick={requestStart}
              className="rounded-lg bg-[#128c7e] py-2 text-sm font-semibold text-white disabled:opacity-40"
            >
              Start bulk send
            </button>
            <button type="button" disabled={batch?.status !== 'running'} onClick={() => control.mutate('pause')} className="rounded-lg border py-2 text-sm font-semibold disabled:opacity-40">Pause</button>
            <button type="button" disabled={batch?.status !== 'paused'} onClick={() => control.mutate('resume')} className="rounded-lg border py-2 text-sm font-semibold disabled:opacity-40">Resume</button>
            <button type="button" disabled={!batch || !['running', 'paused'].includes(batch.status)} onClick={() => control.mutate('stop')} className="col-span-2 rounded-lg border border-red-200 py-2 text-sm font-semibold text-red-700 disabled:opacity-40">Stop</button>
          </div>

          {batch && (
            <div className="mt-4">
              <p className="text-sm font-semibold text-[#12352c]">
                {batch.status} — {batch.sentCount} accepted, {batch.failedCount} failed (of {batch.validCount})
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-[#f4fbf7] p-2"><b>{batch.validCount}</b><br />Total</div>
                <div className="rounded-lg bg-[#f4fbf7] p-2"><b>{batch.queuedCount}</b><br />Queued</div>
                <div className="rounded-lg bg-[#f4fbf7] p-2"><b>{batch.sentCount}</b><br />Sent</div>
                <div className="rounded-lg bg-[#f4fbf7] p-2"><b>{batch.deliveredCount}</b><br />Delivered</div>
                <div className="rounded-lg bg-[#f4fbf7] p-2"><b>{batch.failedCount}</b><br />Failed</div>
                <div className="rounded-lg bg-[#f4fbf7] p-2"><b>{batch.skippedCount}</b><br />Skipped</div>
              </div>
              {batch.campaignId && (
                <Link className="mt-2 inline-block text-xs font-semibold text-[#128c7e]" to={`/whatsapp-crm/campaigns/${batch.campaignId}`}>
                  Open in Campaigns
                </Link>
              )}

              <div className="mt-3 grid gap-3">
                <div className="rounded-xl border border-red-100 bg-[#fff8f7] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#9a3412]">
                      Failed numbers ({failedRows.length || batch.failedCount})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={!failedRows.length}
                        onClick={() => loadPhonesForResend(failedPhonesText, 'failed')}
                        className="rounded-lg bg-[#9a3412] px-2.5 py-1.5 text-[11px] font-semibold text-white disabled:opacity-40"
                      >
                        Load for resend
                      </button>
                      <button
                        type="button"
                        disabled={!failedRows.length}
                        onClick={() => void copyPhoneList(failedPhonesText, 'failed')}
                        className="rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-semibold text-[#9a3412] disabled:opacity-40"
                      >
                        Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => void downloadFailed()}
                        className="rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-semibold text-[#9a3412]"
                      >
                        CSV
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 text-[11px] leading-4 text-[#9a3412]/80">
                    Clean list for retry. Meta often blocks with code 131049.
                  </p>
                  {failedRows.length > 0 ? (
                    <div className="mt-2 max-h-56 overflow-auto rounded-lg border border-red-100 bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="sticky top-0 bg-[#fff1ef]">
                          <tr>
                            <th className="w-10 p-2">#</th>
                            <th className="p-2">Number</th>
                            <th className="p-2">Reason</th>
                          </tr>
                        </thead>
                        <tbody>
                          {failedRows.map((row, index) => (
                            <tr key={`failed-${row.phone}-${index}`} className="border-t border-[#fde8e4]">
                              <td className="p-2 tabular-nums text-[#9a3412]/60">{index + 1}</td>
                              <td className="whitespace-nowrap p-2 font-semibold tabular-nums text-[#12352c]">
                                {formatBulkPhone(row.phone)}
                              </td>
                              <td className="p-2 text-[#9a3412]" title={row.error || row.status}>
                                {shortBulkError(row.error, row.status)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-[#5b726a]">No failed numbers yet.</p>
                  )}
                </div>

                <div className="rounded-xl border border-[#cfe8dc] bg-[#f4fbf7] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#146c54]">
                      Success numbers ({successRows.length || batch.deliveredCount || batch.sentCount})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={!successRows.length}
                        onClick={() => void copyPhoneList(successPhonesText, 'success')}
                        className="rounded-lg border border-[#9ecfbe] px-2.5 py-1.5 text-[11px] font-semibold text-[#146c54] disabled:opacity-40"
                      >
                        Copy
                      </button>
                      <button
                        type="button"
                        disabled={!successRows.length}
                        onClick={() => downloadPhoneList(successPhonesText, 'success')}
                        className="rounded-lg border border-[#9ecfbe] px-2.5 py-1.5 text-[11px] font-semibold text-[#146c54] disabled:opacity-40"
                      >
                        CSV
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 text-[11px] leading-4 text-[#3d5c52]">
                    Delivered / sent / accepted numbers from this batch.
                  </p>
                  {successRows.length > 0 ? (
                    <div className="mt-2 max-h-56 overflow-auto rounded-lg border border-[#d7ebe2] bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="sticky top-0 bg-[#e7f6ef]">
                          <tr>
                            <th className="w-10 p-2">#</th>
                            <th className="p-2">Number</th>
                            <th className="p-2">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {successRows.map((row, index) => (
                            <tr key={`ok-${row.phone}-${index}`} className="border-t border-[#eef5f1]">
                              <td className="p-2 tabular-nums text-[#5b726a]">{index + 1}</td>
                              <td className="whitespace-nowrap p-2 font-semibold tabular-nums text-[#12352c]">
                                {formatBulkPhone(row.phone)}
                              </td>
                              <td className="p-2 capitalize text-[#146c54]">{row.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-[#5b726a]">No success numbers yet.</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      <section className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="mb-2 font-semibold text-[#12352c]">Recent bulk batches</h2>
        <div className="space-y-2">
          {(historyQuery.data ?? []).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setBatchId(item.id)}
              className="flex w-full items-center justify-between rounded-lg border border-[#e5efe9] px-3 py-2 text-left text-sm"
            >
              <span>{item.batchName} · {item.templateName}{item.isTest ? ' · test' : ''}</span>
              <span className="text-xs text-[#5b726a]">{item.status} · {item.sentCount}/{item.validCount}</span>
            </button>
          ))}
          {!historyQuery.data?.length && <p className="text-sm text-[#5b726a]">No bulk batches yet.</p>}
        </div>
      </section>

      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5">
            <h3 className="text-lg font-semibold text-[#12352c]">Start bulk send?</h3>
            <ul className="mt-3 space-y-1 text-sm text-[#3d5c52]">
              <li>Template: {selected?.name}</li>
              <li>Status: approved</li>
              <li>Valid recipients: {cleaned.validCount}</li>
              <li>Media: {needsMedia ? (mediaReady ? 'selected' : 'missing') : 'not required'}</li>
            </ul>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => setConfirmOpen(false)}>Cancel</button>
              <button type="button" className="rounded-lg bg-[#128c7e] px-3 py-2 text-sm font-semibold text-white" onClick={() => startSend.mutate(false)}>Confirm send</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
