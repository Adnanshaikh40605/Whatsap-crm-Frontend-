import type { ReactNode } from 'react'
import { Handle, Position } from '@xyflow/react'
import { Image, MessageSquare, MousePointer, Play, UserCheck } from 'lucide-react'
import { NODE_TYPE_META } from './constants'

type ReplyType = 'simple' | 'media' | 'interactive'

function FlowHandle({
  type,
  position,
  id,
  className = '',
}: {
  type: 'source' | 'target'
  position: Position
  id?: string
  className?: string
}) {
  return (
    <Handle
      id={id}
      type={type}
      position={position}
      className={`flow-handle ${className}`}
    />
  )
}

function NodeShell({
  accent,
  muted,
  icon,
  title,
  badge,
  children,
  showSource = true,
  showTarget = true,
}: {
  accent: string
  muted: string
  icon: ReactNode
  title: string
  badge?: string
  children: ReactNode
  showSource?: boolean
  showTarget?: boolean
}) {
  return (
    <div className="flow-node-card" style={{ '--node-accent': accent, '--node-muted': muted } as React.CSSProperties}>
      {showTarget && <FlowHandle type="target" position={Position.Left} />}
      <div className="flow-node-header">
        <div className="flow-node-icon">{icon}</div>
        <div className="flow-node-title-wrap">
          <span className="flow-node-title">{title}</span>
          {badge && <span className="flow-node-badge">{badge}</span>}
        </div>
      </div>
      <div className="flow-node-body">{children}</div>
      {showSource && <FlowHandle type="source" position={Position.Right} />}
    </div>
  )
}

export function StartNode({ data }: { data: { trigger?: string } }) {
  const meta = NODE_TYPE_META.start
  return (
    <NodeShell
      accent={meta.accent}
      muted={meta.muted}
      icon={<Play className="h-3.5 w-3.5" strokeWidth={2.5} />}
      title="Start"
      badge="Trigger"
      showTarget={false}
    >
      <p className="flow-node-label">Keyword</p>
      <p className="flow-node-value">{data.trigger || 'hi'}</p>
    </NodeShell>
  )
}

export function ReplyNode({
  data,
}: {
  data: {
    title?: string
    content?: string
    mediaUrl?: string
    mediaType?: string
    options?: string[]
    replyType?: ReplyType
  }
}) {
  const replyType = data.replyType || 'simple'
  const options = data.options || []
  const meta = NODE_TYPE_META[replyType]
  const icon =
    replyType === 'media' ? (
      <Image className="h-3.5 w-3.5" strokeWidth={2.5} />
    ) : replyType === 'interactive' ? (
      <MousePointer className="h-3.5 w-3.5" strokeWidth={2.5} />
    ) : (
      <MessageSquare className="h-3.5 w-3.5" strokeWidth={2.5} />
    )

  return (
    <div
      className="flow-node-card"
      style={{ '--node-accent': meta.accent, '--node-muted': meta.muted } as React.CSSProperties}
    >
      <FlowHandle type="target" position={Position.Left} />
      <div className="flow-node-header">
        <div className="flow-node-icon">{icon}</div>
        <div className="flow-node-title-wrap">
          <span className="flow-node-title">{data.title || meta.label}</span>
          <span className="flow-node-badge">{replyType}</span>
        </div>
      </div>
      <div className="flow-node-body space-y-2">
        {replyType === 'media' && (
          <div className="flow-node-media">
            <span className="flow-node-media-type">{data.mediaType || 'image'}</span>
            <span className="flow-node-media-status">
              {data.mediaUrl ? 'Media attached' : 'Add media URL'}
            </span>
          </div>
        )}
        {data.content && (
          <p className="flow-node-content">{data.content}</p>
        )}
        {replyType === 'interactive' && (
          <div className="flow-node-options">
            {options.map((option, index) => (
              <div key={`${option}-${index}`} className="flow-node-option">
                <span className="flow-node-option-label">{option}</span>
                <FlowHandle
                  id={`option-${index}`}
                  type="source"
                  position={Position.Right}
                  className="flow-handle flow-handle-option"
                />
              </div>
            ))}
          </div>
        )}
      </div>
      {replyType !== 'interactive' && <FlowHandle type="source" position={Position.Right} />}
    </div>
  )
}

export function LeadNode({ data }: { data: { title?: string; message?: string } }) {
  const meta = NODE_TYPE_META.lead
  return (
    <NodeShell
      accent={meta.accent}
      muted={meta.muted}
      icon={<UserCheck className="h-3.5 w-3.5" strokeWidth={2.5} />}
      title={data.title || 'Lead Capture'}
      badge="Lead"
      showSource={false}
    >
      <p className="flow-node-content">{data.message || 'Thank you! We will contact you soon.'}</p>
    </NodeShell>
  )
}

export const flowNodeTypes = {
  start: StartNode,
  simple: ReplyNode,
  media: ReplyNode,
  interactive: ReplyNode,
  options: ReplyNode,
  lead: LeadNode,
}
