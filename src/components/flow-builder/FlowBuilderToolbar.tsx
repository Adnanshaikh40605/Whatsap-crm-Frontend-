import type { ReactNode } from 'react'
import { useEffect, useRef } from 'react'
import {
  ArrowLeft,
  ChevronDown,
  GitBranch,
  Image,
  MessageSquare,
  MousePointer,
  Save,
} from 'lucide-react'
import { Button } from '../ui/Button'

type AddNodeType = 'simple' | 'media' | 'interactive'

interface FlowBuilderToolbarProps {
  flowTitle?: string
  trigger?: string
  isActive?: boolean
  addMenuOpen: boolean
  saving: boolean
  toggling: boolean
  onBack: () => void
  onToggleAddMenu: () => void
  onAddNode: (type: AddNodeType) => void
  onToggleStatus: () => void
  onSave: () => void
}

const ADD_OPTIONS: {
  type: AddNodeType
  label: string
  description: string
  icon: ReactNode
  accent: string
}[] = [
  {
    type: 'simple',
    label: 'Simple Reply',
    description: 'Send a text message',
    icon: <MessageSquare className="h-4 w-4" />,
    accent: '#0a474c',
  },
  {
    type: 'media',
    label: 'Media Reply',
    description: 'Image, video, or document',
    icon: <Image className="h-4 w-4" />,
    accent: '#1876f2',
  },
  {
    type: 'interactive',
    label: 'Interactive Reply',
    description: 'Buttons with branching paths',
    icon: <MousePointer className="h-4 w-4" />,
    accent: '#7c3aed',
  },
]

export function FlowBuilderToolbar({
  flowTitle,
  trigger,
  isActive,
  addMenuOpen,
  saving,
  toggling,
  onBack,
  onToggleAddMenu,
  onAddNode,
  onToggleStatus,
  onSave,
}: FlowBuilderToolbarProps) {
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!addMenuOpen) return
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onToggleAddMenu()
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onToggleAddMenu()
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [addMenuOpen, onToggleAddMenu])

  return (
    <header className="flow-builder-toolbar">
      <div className="flow-builder-toolbar-left">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>
        <div className="flow-builder-toolbar-divider" />
        <div className="flow-builder-toolbar-meta">
          <div className="flow-builder-toolbar-icon">
            <GitBranch className="h-4 w-4" />
          </div>
          <div>
            <h1 className="flow-builder-toolbar-title">Bot Flow Builder</h1>
            <p className="flow-builder-toolbar-subtitle">
              {flowTitle || 'Untitled flow'}
              {trigger ? ` · Trigger: ${trigger}` : ''}
            </p>
          </div>
        </div>
      </div>

      <div className="flow-builder-toolbar-right">
        <div className="flow-builder-status">
          <span className="flow-builder-status-label">Status</span>
          <button
            type="button"
            role="switch"
            aria-checked={isActive}
            disabled={toggling}
            onClick={onToggleStatus}
            className={`flow-builder-toggle ${isActive ? 'is-active' : ''}`}
          >
            <span className="flow-builder-toggle-thumb" />
          </button>
          <span className={`flow-builder-status-pill ${isActive ? 'is-active' : ''}`}>
            {isActive ? 'Active' : 'Inactive'}
          </span>
        </div>

        <div className="relative" ref={menuRef}>
          <Button onClick={onToggleAddMenu} className="flow-builder-add-btn">
            Add Reply
            <ChevronDown className={`h-4 w-4 transition-transform ${addMenuOpen ? 'rotate-180' : ''}`} />
          </Button>
          {addMenuOpen && (
            <div className="flow-builder-add-menu">
              <p className="flow-builder-add-menu-title">Choose reply type</p>
              {ADD_OPTIONS.map((option) => (
                <button
                  key={option.type}
                  type="button"
                  onClick={() => onAddNode(option.type)}
                  className="flow-builder-add-menu-item"
                >
                  <span className="flow-builder-add-menu-icon" style={{ color: option.accent }}>
                    {option.icon}
                  </span>
                  <span className="flow-builder-add-menu-copy">
                    <span className="flow-builder-add-menu-label">{option.label}</span>
                    <span className="flow-builder-add-menu-desc">{option.description}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <Button loading={saving} onClick={onSave}>
          <Save className="h-4 w-4" />
          Save Flow
        </Button>
      </div>
    </header>
  )
}
