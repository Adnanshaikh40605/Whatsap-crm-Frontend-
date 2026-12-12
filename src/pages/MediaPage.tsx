import { useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileText, Image, Upload, Video } from 'lucide-react'
import { campaignApi } from '../lib/api'
import { PageHeader, DataTable } from '../components/ui/PageLayout'
import { Button } from '../components/ui/Button'
import { formatDate } from '../lib/utils'

interface MediaAsset {
  id: string
  name: string
  asset_type: 'image' | 'video' | 'document' | 'pdf'
  file_url: string
  mime_type: string
  file_size: number
  meta_media_id: string
  created_at: string
}

const assetIcons = {
  image: Image,
  video: Video,
  document: FileText,
  pdf: FileText,
}

function detectAssetType(file: File): MediaAsset['asset_type'] {
  if (file.type.startsWith('image/')) return 'image'
  if (file.type.startsWith('video/')) return 'video'
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) return 'pdf'
  return 'document'
}

function formatBytes(value: number) {
  if (!value) return '-'
  const units = ['B', 'KB', 'MB', 'GB']
  let size = value
  let unit = 0
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024
    unit += 1
  }
  return `${size.toFixed(size >= 10 ? 0 : 1)} ${units[unit]}`
}

export function MediaPage() {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [dragging, setDragging] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [uploadingNames, setUploadingNames] = useState<string[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({})

  const { data, isLoading } = useQuery({
    queryKey: ['media-assets'],
    queryFn: () => campaignApi.media().then((r) => r.data.results ?? r.data.data ?? r.data),
  })

  const media = useMemo(() => ((data as MediaAsset[]) ?? []).filter((asset) => {
    const haystack = `${asset.name} ${asset.asset_type} ${asset.mime_type}`.toLowerCase()
    return !search || haystack.includes(search.toLowerCase())
  }), [data, search])

  const upload = useMutation({
    mutationFn: (file: File) => {
      const payload = new FormData()
      payload.append('name', file.name)
      payload.append('asset_type', detectAssetType(file))
      payload.append('file', file)
      return campaignApi.uploadMedia(payload)
    },
  })

  const uploadFiles = async (list: FileList | File[] | null) => {
    const files = Array.from(list ?? [])
    if (!files.length) return
    setUploadError('')
    setUploadingNames(files.map((f) => f.name))
    const failed: string[] = []
    for (const file of files) {
      if (file.size > 100 * 1024 * 1024) {
        failed.push(`${file.name} (over 100 MB)`)
        continue
      }
      try {
        await upload.mutateAsync(file)
      } catch {
        failed.push(file.name)
      }
    }
    setUploadingNames([])
    await queryClient.invalidateQueries({ queryKey: ['media-assets'] })
    if (failed.length) setUploadError(`Could not upload: ${failed.join(', ')}`)
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Media Library"
        subtitle="Upload images, videos, PDFs, and documents for WhatsApp templates and campaigns"
      />

      <div className="surface-card mb-4 p-4">
        <div className="mb-3 flex items-center gap-2">
          <Upload className="h-4 w-4 text-brand-600" />
          <h3 className="font-semibold" style={{ color: 'var(--text-primary)' }}>Upload media</h3>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,video/*,.pdf,.doc,.docx"
          className="hidden"
          onChange={(event) => {
            void uploadFiles(event.target.files)
            event.target.value = ''
          }}
        />
        <div
          role="button"
          tabIndex={0}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') fileInputRef.current?.click() }}
          onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
          onDragEnter={(event) => { event.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            void uploadFiles(event.dataTransfer.files)
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
            dragging ? 'border-[#128c7e] bg-[#e6f6f1]' : 'border-[#9fcfbf] bg-[#f7fbf9] hover:bg-[#eef8f3]'
          }`}
        >
          <Upload className="mb-2 h-6 w-6 text-[#128c7e]" />
          {uploadingNames.length ? (
            <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Uploading {uploadingNames.length} file{uploadingNames.length > 1 ? 's' : ''}…
            </p>
          ) : (
            <>
              <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                {dragging ? 'Drop to upload' : 'Drag and drop files here, or click to choose'}
              </p>
              <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary, #5b726a)' }}>
                Images (JPG, PNG), videos (MP4), PDFs and documents. You can select several at once.
              </p>
            </>
          )}
        </div>
        {uploadError && <p className="mt-2 text-sm text-red-600">{uploadError}</p>}
      </div>

      <DataTable
        columns={[
          { key: 'name', label: 'File', render: (asset) => {
            const Icon = assetIcons[asset.asset_type] ?? FileText
            const showThumb = asset.asset_type === 'image' && asset.file_url && !brokenThumbs[asset.id]
            return (
              <div className="flex items-center gap-2">
                {showThumb ? (
                  <img
                    src={asset.file_url}
                    alt={asset.name}
                    loading="lazy"
                    onError={() => setBrokenThumbs((prev) => ({ ...prev, [asset.id]: true }))}
                    className="h-10 w-10 rounded-lg border object-cover"
                  />
                ) : (
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600" title={asset.asset_type === 'image' ? 'Preview unavailable. Upload this image again.' : undefined}>
                    <Icon className="h-4 w-4" />
                  </span>
                )}
                <span className="font-medium">{asset.name}</span>
              </div>
            )
          } },
          { key: 'asset_type', label: 'Type', render: (asset) => <span className="capitalize">{asset.asset_type}</span> },
          { key: 'file_size', label: 'Size', render: (asset) => formatBytes(asset.file_size) },
          { key: 'meta_media_id', label: 'Meta Media ID', render: (asset) => asset.meta_media_id || 'Upload to Meta on send' },
          { key: 'created_at', label: 'Uploaded', render: (asset) => formatDate(asset.created_at) },
        ]}
        data={media}
        search={search}
        onSearch={setSearch}
        loading={isLoading}
        actions={(asset) => asset.file_url ? (
          <Button size="sm" variant="secondary" onClick={() => window.open(asset.file_url, '_blank')}>
            Open
          </Button>
        ) : null}
      />
    </div>
  )
}
