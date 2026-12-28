
import type { TreeEntry } from '../core/types'

export interface DirectoryReadResult {
    rootName: string
    entries: TreeEntry[]
}

interface BrowserFileHandle {
    kind: 'file'
    name: string
    getFile(): Promise<File>
}

interface BrowserDirectoryHandle {
    kind: 'directory'
    name: string
    entries(): AsyncIterable<
        [string, BrowserFileHandle | BrowserDirectoryHandle]
    >
}

interface DirectoryPickerWindow extends Window {
    showDirectoryPicker?: () => Promise<BrowserDirectoryHandle>
}

interface WebkitFile extends File {
    webkitRelativePath: string
}

interface DroppedEntry {
    isFile: boolean
    isDirectory: boolean
    name: string
    fullPath: string
}


interface DroppedDirectoryEntry extends DroppedEntry {
    createReader(): {
        readEntries(
            success: (entries: DroppedEntry[]) => void,
            error?: (error: DOMException) => void,
        ): void
    }
}

type DroppedDataTransferItem = DataTransferItem & {
    webkitGetAsEntry(): FileSystemEntry | null
}

export async function readDirectory(): Promise<DirectoryReadResult | null> {
    const browserWindow = window as DirectoryPickerWindow

    if (browserWindow.showDirectoryPicker) {
        try {
            const directory = await browserWindow.showDirectoryPicker()
            const entries: TreeEntry[] = []

            async function readContents(
                handle: BrowserDirectoryHandle,
                parentPath: string,
            ): Promise<void> {
                for await (const [name, child] of handle.entries()) {
                    const path = parentPath
                        ? `${parentPath}/${name}`
                        : name

                    if (child.kind === 'directory') {
                        entries.push({
                            path,
                            type: 'directory',
                        })

                        await readContents(child, path)
                    } else {
                        entries.push({
                            path,
                            type: 'file',
                        })
                    }
                }
            }

            await readContents(directory, '')

            return {
                rootName: directory.name,
                entries,
            }
        } catch (error) {
            if (
                error instanceof DOMException &&
                error.name === 'AbortError'
            ) {
                return null
            }

            throw error
        }
    }

    return readDirectoryFallback()
}

export async function readDroppedDirectory(
    dataTransfer: DataTransfer,
): Promise<DirectoryReadResult | null> {
    const items = Array.from(dataTransfer.items) as DroppedDataTransferItem[]

    const directoryEntry = items
        .map((item) => item.webkitGetAsEntry?.() ?? null)
        .find((entry) => entry?.isDirectory)

    if (!directoryEntry) {
        throw new Error('Please drop a folder, not individual files.')
    }

    const root = directoryEntry as unknown as DroppedDirectoryEntry
    const entries: TreeEntry[] = []

    async function readDirectoryContents(
        directory: DroppedDirectoryEntry,
        parentPath: string,
    ): Promise<void> {
        const reader = directory.createReader()

        async function getAllEntries(): Promise<DroppedEntry[]> {
            const result: DroppedEntry[] = []

            while (true) {
                const batch = await new Promise<DroppedEntry[]>(
                    (resolve, reject) => {
                        reader.readEntries(resolve, reject)
                    },
                )

                if (batch.length === 0) {
                    break
                }

                result.push(...batch)
            }

            return result
        }

        const children = await getAllEntries()

        for (const child of children) {
            const path = parentPath
                ? `${parentPath}/${child.name}`
                : child.name

            if (child.isDirectory) {
                entries.push({
                    path,
                    type: 'directory',
                })

                await readDirectoryContents(
                    child as unknown as DroppedDirectoryEntry,
                    path,
                )
            } else if (child.isFile) {
                entries.push({
                    path,
                    type: 'file',
                })
            }
        }
    }

    await readDirectoryContents(root, '')

    return {
        rootName: root.name,
        entries,
    }
}

function readDirectoryFallback(): Promise<DirectoryReadResult | null> {
    return new Promise((resolve) => {
        const input = document.createElement('input')

        input.type = 'file'
        input.setAttribute('webkitdirectory', '')
        input.setAttribute('directory', '')
        input.multiple = true

        input.addEventListener('change', () => {
            const files = Array.from(input.files ?? []) as WebkitFile[]

            if (files.length === 0) {
                resolve(null)
                return
            }

            const rootName =
                files[0].webkitRelativePath.split('/')[0]

            const entries: TreeEntry[] = []
            const directories = new Set<string>()

            for (const file of files) {
                const parts = file.webkitRelativePath.split('/')
                const relativeParts = parts.slice(1)

                for (let index = 1; index < relativeParts.length; index++) {
                    const directoryPath = relativeParts
                        .slice(0, index)
                        .join('/')

                    directories.add(directoryPath)
                }

                if (relativeParts.length > 0) {
                    entries.push({
                        path: relativeParts.join('/'),
                        type: 'file',
                    })
                }
            }

            for (const path of directories) {
                entries.push({
                    path,
                    type: 'directory',
                })
            }

            resolve({
                rootName,
                entries,
            })
        }, { once: true })

        input.addEventListener('cancel', () => {
            resolve(null)
        }, { once: true })

        input.click()
    })
}
