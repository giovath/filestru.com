
import './styles/main.css'

import { buildTree } from './core/tree-builder'
import { filterTree } from './core/filters'
import { formatTree } from './core/tree-formatter'
import {
  readDirectory,
  readDroppedDirectory,
} from './adapters/directory-reader'
import type { DirectoryReadResult } from './adapters/directory-reader'
import { copyToClipboard } from './adapters/clipboard'

import type { TreeFilterOptions, TreeNode } from './core/types'

declare global {
  interface Window {
    gtag?: (
      command: string,
      eventName: string,
      parameters?: Record<string, string | number | boolean>,
    ) => void
  }
}

const app = document.querySelector<HTMLDivElement>('#app')

if (!app) {
  throw new Error('Elemento principal da aplicação não encontrado.')
}

const DIRECT_LINK = 'https://uplcm.com/4/12592215'
const AD_SESSION_KEY = 'filestru_ad_shown'

let originalTree: TreeNode | null = null
let currentText = ''
let isReading = false
let isCopying = false
let dragCounter = 0
let adShownInMemory = false

app.innerHTML = `
  <main class="app-shell">
    <header class="topbar">
      <a class="brand" href="#" aria-label="FileStru início">
        <img
          class="brand-logo"
          src="/assets/FileStru_L.png"
          alt=""
          width="32"
          height="32"
        />
        <span>FileStru</span>
      </a>
      <span class="topbar-note">Folder Structure Copier</span>
    </header>

    <section class="hero">
      <div class="eyebrow">
        <span class="eyebrow-dot"></span>
        SIMPLE. PRIVATE. IN YOUR BROWSER.
      </div>

      <h1>Your folders,<br><span>beautifully structured.</span></h1>

      <p class="hero-description">
        Turn any folder into a clean, shareable text tree.
        No uploads, no accounts, no complications.
      </p>

      <button class="select-button" id="select-folder" type="button">
        <span class="button-icon">＋</span>
        Select a folder
      </button>

      <p class="privacy-note">
        <span>🔒</span> Your files stay on your device.
      </p>
    </section>

    <section class="workspace" aria-label="Folder structure workspace">
      <div class="workspace-heading">
        <div>
          <span class="section-kicker">YOUR WORKSPACE</span>
          <h2>Structure preview</h2>
        </div>
        <span class="status-pill" id="status">Waiting for a folder</span>
      </div>

      <div class="workspace-grid">
        <aside class="settings-panel">
          <div class="panel-heading">
            <h3>Settings</h3>
            <button class="text-button" id="reset-filters" type="button">
              Reset
            </button>
          </div>

          <label class="field-label" for="ignored-patterns">
            Ignore files and folders
          </label>
          <textarea
            id="ignored-patterns"
            rows="6"
            spellcheck="false"
            placeholder="node_modules&#10;.git&#10;dist&#10;*.log"
          >node_modules
.git
dist
build
vendor</textarea>
          <p class="field-help">
            One name or pattern per line. Use *.ext to ignore file extensions.
          </p>

          <div class="field-divider"></div>

          <label class="field-label" for="max-depth">
            Maximum depth
          </label>
          <select id="max-depth">
            <option value="all" hidden>Unlimited</option>
            <option value="1">1 level</option>
            <option value="2">2 levels</option>
            <option value="3">3 levels</option>
            <option value="4">4 levels</option>
            <option value="5" selected>5 levels</option>
          </select>
          <p class="field-help">
            Limit how many directory levels appear in the result.
          </p>
        </aside>

        <div class="preview-panel">
          <div class="preview-toolbar">
            <div class="preview-file">
              <span class="file-icon">▤</span>
              <span id="preview-name">No folder selected</span>
            </div>
            <button class="copy-button" id="copy-tree" type="button" disabled>
              Copy structure
            </button>
          </div>

          <p
            class="field-help"
            style="margin: 0; padding: 8px 15px; border-bottom: 1px solid #e9ece7;"
          >
            Your first copy in each session may open a sponsored tab.
          </p>

          <div class="tree-container">
            <div class="empty-state" id="empty-state">
              <div class="empty-icon">⌘</div>
              <h3>Your folder tree will appear here</h3>
              <p>Select a folder or drag and drop one into this workspace.</p>
            </div>
            <pre class="tree-output" id="tree-output" hidden></pre>
          </div>

          <div class="preview-footer">
            <span id="item-count">No items yet</span>
            <span>Plain text output</span>
          </div>
        </div>
      </div>
    </section>

    <footer class="footer">
      <span>FileStru</span>
      <span>Made for developers and organized minds.</span>
    </footer>

    <div class="toast" id="toast" role="status" aria-live="polite"></div>
  </main>
`

const selectButton = document.querySelector<HTMLButtonElement>('#select-folder')!
const copyButton = document.querySelector<HTMLButtonElement>('#copy-tree')!
const resetButton = document.querySelector<HTMLButtonElement>('#reset-filters')!
const ignoredInput = document.querySelector<HTMLTextAreaElement>('#ignored-patterns')!
const depthInput = document.querySelector<HTMLSelectElement>('#max-depth')!
const treeOutput = document.querySelector<HTMLPreElement>('#tree-output')!
const emptyState = document.querySelector<HTMLDivElement>('#empty-state')!
const status = document.querySelector<HTMLSpanElement>('#status')!
const previewName = document.querySelector<HTMLSpanElement>('#preview-name')!
const itemCount = document.querySelector<HTMLSpanElement>('#item-count')!
const toast = document.querySelector<HTMLDivElement>('#toast')!
const dropTarget = document.querySelector<HTMLDivElement>('.workspace-grid')!

let toastTimeout: number | undefined

// Google Analytics

function trackEvent(
  eventName: string,
  parameters: Record<string, string | number | boolean> = {},
): void {
  if (typeof window.gtag !== 'function') return

  window.gtag('event', eventName, parameters)
}

// Notifications

function showToast(message: string): void {
  toast.textContent = message
  toast.classList.add('visible')

  window.clearTimeout(toastTimeout)
  toastTimeout = window.setTimeout(() => {
    toast.classList.remove('visible')
  }, 2600)
}

// Sponsored ad session control

function hasShownSponsoredAd(): boolean {
  if (adShownInMemory) return true

  try {
    return sessionStorage.getItem(AD_SESSION_KEY) === '1'
  } catch {
    return false
  }
}

function markSponsoredAdAsShown(): void {
  adShownInMemory = true

  try {
    sessionStorage.setItem(AD_SESSION_KEY, '1')
  } catch {
    // The in-memory flag still prevents repeated openings in this page.
  }
}

// Tree and filters

function getFilterOptions(): TreeFilterOptions {
  const depthValue = depthInput.value

  return {
    ignoredPatterns: ignoredInput.value.split('\n'),
    maxDepth: depthValue === 'all' ? null : Number(depthValue),
  }
}

function updatePreview(): void {
  if (!originalTree) return

  const filteredTree = filterTree(originalTree, getFilterOptions())
  currentText = formatTree(filteredTree)

  treeOutput.textContent = currentText
  treeOutput.hidden = false
  emptyState.hidden = true

  const visibleCount = countTreeNodes(filteredTree) - 1
  itemCount.textContent = `${visibleCount} ${visibleCount === 1 ? 'item' : 'items'}`
  status.textContent = 'Structure generated'
  status.classList.add('ready')
  copyButton.disabled = false
}

function countTreeNodes(node: TreeNode): number {
  return 1 + node.children.reduce(
    (total, child) => total + countTreeNodes(child),
    0,
  )
}

function setLoading(loading: boolean): void {
  isReading = loading
  selectButton.disabled = loading
  selectButton.classList.toggle('loading', loading)

  selectButton.innerHTML = loading
    ? '<span class="button-icon">…</span> Reading folder'
    : '<span class="button-icon">＋</span> Select a folder'
}

async function loadDirectory(
  readOperation: () => Promise<DirectoryReadResult | null>,
  source: 'picker' | 'drag_and_drop',
): Promise<void> {
  if (isReading) return

  setLoading(true)

  try {
    const result = await readOperation()

    if (!result) return

    originalTree = buildTree(result.entries, result.rootName)

    previewName.textContent = result.rootName
    updatePreview()

    trackEvent('folder_structure_generated', {
      source,
      visible_items: countTreeNodes(filterTree(originalTree, getFilterOptions())) - 1,
    })

    showToast('Folder structure generated successfully.')
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : 'Could not read this folder.'

    showToast(message)
    console.error(error)
  } finally {
    setLoading(false)
  }
}

selectButton.addEventListener('click', () => {
  trackEvent('select_folder')

  void loadDirectory(readDirectory, 'picker')
})

// Drag and drop area

dropTarget.style.position = 'relative'

const dropOverlay = document.createElement('div')

dropOverlay.textContent = 'Drop your folder here'

Object.assign(dropOverlay.style, {
  position: 'absolute',
  inset: '0',
  zIndex: '10',
  display: 'none',
  alignItems: 'center',
  justifyContent: 'center',
  border: '2px dashed #39966b',
  borderRadius: '12px',
  background: 'rgba(240, 250, 244, 0.96)',
  color: '#23744f',
  fontSize: '18px',
  fontWeight: '600',
  pointerEvents: 'none',
})

dropTarget.appendChild(dropOverlay)

dropTarget.addEventListener('dragenter', (event) => {
  event.preventDefault()

  if (isReading) return

  dragCounter++
  dropOverlay.style.display = 'flex'
})

dropTarget.addEventListener('dragover', (event) => {
  event.preventDefault()

  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'copy'
  }
})

dropTarget.addEventListener('dragleave', (event) => {
  event.preventDefault()

  if (isReading) return

  dragCounter = Math.max(0, dragCounter - 1)

  if (dragCounter === 0) {
    dropOverlay.style.display = 'none'
  }
})

dropTarget.addEventListener('drop', (event) => {
  event.preventDefault()

  dragCounter = 0
  dropOverlay.style.display = 'none'

  if (isReading || !event.dataTransfer) return

  const dataTransfer = event.dataTransfer

  void loadDirectory(
    () => readDroppedDirectory(dataTransfer),
    'drag_and_drop',
  )
})

// Prevent the browser from opening dropped files outside the workspace.

document.addEventListener('dragover', (event) => {
  event.preventDefault()
})

document.addEventListener('drop', (event) => {
  event.preventDefault()
})

// Clipboard and sponsored Direct Link

copyButton.addEventListener('click', async () => {
  if (!currentText || isCopying) return

  isCopying = true
  copyButton.disabled = true

  let copyOperation: Promise<void>

  try {
    // Start clipboard access before opening a new tab.
    copyOperation = copyToClipboard(currentText)
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : 'Could not copy the structure.'

    showToast(message)
    isCopying = false
    copyButton.disabled = !currentText
    return
  }

  let sponsoredWindow: Window | null = null

  if (!hasShownSponsoredAd()) {
    try {
      // Reserve the tab synchronously during the user's click.
      sponsoredWindow = window.open('about:blank', '_blank')

      if (sponsoredWindow) {
        sponsoredWindow.opener = null
      }
    } catch {
      sponsoredWindow = null
    }
  }

  try {
    await copyOperation

    showToast('Structure copied to clipboard.')

    trackEvent('copy_success')

    if (sponsoredWindow) {
      try {
        sponsoredWindow.location.href = DIRECT_LINK

        markSponsoredAdAsShown()

        trackEvent('sponsored_redirect_initiated', {
          placement: 'copy_button',
        })
      } catch {
        sponsoredWindow.close()
      }
    }
  } catch (error) {
    if (sponsoredWindow) {
      sponsoredWindow.close()
    }

    const message = error instanceof Error
      ? error.message
      : 'Could not copy the structure.'

    showToast(message)
  } finally {
    isCopying = false
    copyButton.disabled = !currentText
  }
})

// Filters

ignoredInput.addEventListener('change', () => {
  updatePreview()

  trackEvent('filter_changed', {
    filter_type: 'ignored_patterns',
  })
})

depthInput.addEventListener('change', () => {
  updatePreview()

  trackEvent('filter_changed', {
    filter_type: 'maximum_depth',
    depth: depthInput.value,
  })
})

resetButton.addEventListener('click', () => {
  ignoredInput.value = 'node_modules\n.git\ndist\nbuild\nvendor'
  depthInput.value = '5'

  updatePreview()

  trackEvent('reset_filters')

  showToast('Filters restored to defaults.')
})
