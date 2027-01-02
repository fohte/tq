import '@milkdown/crepe/theme/common/style.css'
import '@milkdown/crepe/theme/frame-dark.css'
import '#components/ui/markdown-editor.css'

import { shift } from '@floating-ui/dom'
import { Crepe } from '@milkdown/crepe'
import { EditorStatus, editorViewCtx, serializerCtx } from '@milkdown/kit/core'
import type { Node as ProseMirrorNode } from '@milkdown/kit/prose/model'
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state'
import { $prose, replaceAll } from '@milkdown/kit/utils'
import { upload, uploadConfig } from '@milkdown/plugin-upload'
import { Milkdown, MilkdownProvider, useEditor } from '@milkdown/react'
import {
  ProsemirrorAdapterProvider,
  useWidgetViewFactory,
} from '@prosemirror-adapter/react'
import { useEffect, useRef } from 'react'

import { assetBlockNodeView, assetInlineNodeView } from '#lib/asset-node-view'
import {
  handleAssetLoadError,
  resolveAssetSrc,
  uploadAssetFile,
  uploadAssetFiles,
} from '#lib/asset-upload'
import { createEndKeyPlugin } from '#lib/editor-end-key-plugin'
import { createImageSourceRevealPlugin } from '#lib/image-source-reveal/plugin'
import { createInlineReferencePlugin } from '#lib/inline-reference/plugin'
import { inlineReferenceProviders } from '#lib/inline-reference/providers/index'
import { taskMentionAutocompletePlugin } from '#lib/inline-reference/providers/task-mention-autocomplete-plugin'
import { createInlineReferenceViewModeStore } from '#lib/inline-reference/view-mode'
import { linkDestinationSchema } from '#lib/link-schema'
import { listIndentKeymap } from '#lib/list-indent-keymap'

export interface CrepeEditorProps {
  defaultValue?: string
  onChange?: (markdown: string) => void
  onFocusedDocumentChange?: (readMarkdown: () => string) => void
  placeholder?: string
  focusOnEdit?: boolean
  focusAtEnd?: boolean
  skipNoopChanges?: boolean
  // Only honored together with `skipNoopChanges`.
  reportChangesImmediately?: boolean
  onEndKey?: (() => void) | undefined
  // Also controls Crepe's readOnly (view => readOnly, edit => editable): the
  // two always move together, since an editable+chip combination would let
  // mid-edit typing form a chip out from under the cursor.
  mode: 'view' | 'edit'
}

interface EditSession {
  initialMarkdown: string
  hasChanged: boolean
  lastNotifiedMarkdown: string
}

interface EditSessionChange {
  session: EditSession
  markdown: string
}

function createEditSession(initialMarkdown: string): EditSession {
  return {
    initialMarkdown,
    hasChanged: false,
    lastNotifiedMarkdown: initialMarkdown,
  }
}

function serializeWithoutEmptyTrailingParagraph(
  doc: ProseMirrorNode,
  serialize: (doc: ProseMirrorNode) => string,
): string {
  const lastChild = doc.lastChild
  if (lastChild?.type.name !== 'paragraph' || lastChild.content.size !== 0)
    return serialize(doc)
  if (doc.childCount === 1) return ''

  const contentWithoutTrailingParagraph = doc.content.cut(
    0,
    doc.content.size - lastChild.nodeSize,
  )
  return serialize(doc.copy(contentWithoutTrailingParagraph))
}

function getEditorMarkdown(crepe: Crepe): string {
  return crepe.editor.action((ctx) => {
    const doc = ctx.get(editorViewCtx).state.doc
    return serializeWithoutEmptyTrailingParagraph(doc, ctx.get(serializerCtx))
  })
}

// Walks up from `el` to the nearest ancestor with its own left padding —
// the visual card each call site wraps `MarkdownEditor` in, however many
// unpadded divs sit between them.
function findPaddedAncestor(el: HTMLElement): HTMLElement | null {
  let current = el.parentElement
  while (current) {
    if (parseFloat(getComputedStyle(current).paddingLeft) > 0) {
      return current
    }
    current = current.parentElement
  }
  return null
}

function CrepeEditor({
  defaultValue,
  onChange,
  onFocusedDocumentChange,
  placeholder,
  mode,
  focusOnEdit = false,
  focusAtEnd = false,
  skipNoopChanges = false,
  reportChangesImmediately = false,
  onEndKey,
}: CrepeEditorProps) {
  const crepeRef = useRef<Crepe | null>(null)
  const viewModeStoreRef = useRef<ReturnType<
    typeof createInlineReferenceViewModeStore
  > | null>(null)
  const widgetViewFactory = useWidgetViewFactory()
  // Matches what the Crepe instance was last given, so a `defaultValue`
  // change that arrives while the user is mid-edit stays pending (not
  // dropped) until mode returns to 'view' — see the sync effect below.
  const lastSyncedValueRef = useRef(defaultValue ?? '')
  const editSessionRef = useRef<EditSession | null>(null)
  const modeRef = useRef(mode)
  // Milkdown delays change callbacks, so retain each changed doc's edit
  // session and Markdown.
  const editSessionByDocRef = useRef(
    new WeakMap<ProseMirrorNode, EditSessionChange | null>(),
  )

  const { loading } = useEditor((root) => {
    // Clamp the handle to the nearest padded ancestor so it uses that
    // padding before overlapping the block's text. Some call sites nest
    // `root` inside one or more unpadded wrapper divs before their card,
    // so a fixed number of parentElement hops can't find it reliably.
    const boundary = findPaddedAncestor(root) ?? root
    const crepe = new Crepe({
      root,
      defaultValue: defaultValue ?? '',
      ...(placeholder != null ? { placeholder } : {}),
      featureConfigs: {
        // Numbers every nesting level with digits.
        [Crepe.Feature.ListItem]: { orderedListMarkers: ['decimal'] },
        [Crepe.Feature.BlockEdit]: {
          blockHandle: {
            // Keeps the handle flush against the block; at this offset it
            // sits partly left of the editor's own content box.
            getOffset: () => 0,
            // crossAxis: shift()'s cross axis is the placement's side axis
            // (x, for this handle's 'left' placement) — the axis that
            // actually needs clamping when `boundary` cuts it off.
            middleware: [shift({ crossAxis: true, boundary })],
          },
        },
        [Crepe.Feature.ImageBlock]: {
          onUpload: (file) =>
            uploadAssetFile(file).match(
              (src) => src,
              (error) => {
                // eslint-disable-next-line no-restricted-syntax -- Crepe's onUpload/proxyDomURL callbacks are a throwing contract (external SDK), not Result-aware
                throw error
              },
            ),
          proxyDomURL: (src) =>
            resolveAssetSrc(src).match(
              (resolvedSrc) => resolvedSrc,
              (error) => {
                // eslint-disable-next-line no-restricted-syntax -- Crepe's onUpload/proxyDomURL callbacks are a throwing contract (external SDK), not Result-aware
                throw error
              },
            ),
          onImageLoadError: handleAssetLoadError,
        },
      },
    })

    // Initial mode only: unlike the props above, this never re-runs on
    // rerender (useEditor memoizes this callback once), so later changes are
    // instead applied via the effect below.
    crepe.setReadonly(mode === 'view')
    const viewModeStore = createInlineReferenceViewModeStore(mode)

    // Crepe's image-block feature only covers file-picker uploads; wire up
    // plugin-upload so pasting/dropping an image or video anywhere in the
    // editor uploads it too.
    crepe.editor
      .use(assetBlockNodeView)
      .use(assetInlineNodeView)
      .use(upload)
      .use(linkDestinationSchema)
      .config((ctx) => {
        ctx.update(uploadConfig.key, (prev) => ({
          ...prev,
          uploader: (files, schema) =>
            uploadAssetFiles(files, (src, alt) =>
              schema.nodes['image']?.createAndFill({ src, alt }),
            ),
        }))
      })
      .use(taskMentionAutocompletePlugin)
      .use(createImageSourceRevealPlugin(widgetViewFactory, viewModeStore))
      .use(listIndentKeymap)

    for (const provider of inlineReferenceProviders) {
      provider.registerPlugin(
        (inlineReferenceProvider) =>
          createInlineReferencePlugin(
            inlineReferenceProvider,
            widgetViewFactory,
            viewModeStore,
          ),
        (plugin) => {
          crepe.editor.use(plugin)
        },
      )
    }

    // After the plugins above, so that their menus take the keys first.
    if (onEndKey != null) crepe.editor.use(createEndKeyPlugin(onEndKey))

    if (onFocusedDocumentChange != null) {
      crepe.editor.use(
        $prose(
          (ctx) =>
            new Plugin({
              key: new PluginKey('focused-markdown-reader'),
              view: (view) => {
                const serialize = ctx.get(serializerCtx)
                let currentDoc = view.state.doc
                const readMarkdown = () => serialize(currentDoc)
                return {
                  update: (nextView, previousState) => {
                    if (previousState.doc.eq(nextView.state.doc)) return
                    currentDoc = nextView.state.doc
                    // Both responsive modal variants stay mounted, so an inactive editor must not replace the reader for the focused one.
                    if (nextView.hasFocus()) {
                      onFocusedDocumentChange(readMarkdown)
                    }
                  },
                }
              },
            }),
        ),
      )
    }

    if (onChange && skipNoopChanges) {
      const report = (doc: ProseMirrorNode) => {
        const change = editSessionByDocRef.current.get(doc)
        if (change == null) return

        const { session, markdown } = change
        if (!session.hasChanged && markdown === session.initialMarkdown) return
        if (markdown === session.lastNotifiedMarkdown) return

        session.hasChanged = true
        session.lastNotifiedMarkdown = markdown
        onChange(markdown)
      }
      crepe.editor.use(
        $prose(
          (ctx) =>
            new Plugin({
              key: new PluginKey('markdown-edit-session'),
              view: (view) => {
                const session =
                  modeRef.current === 'edit'
                    ? createEditSession(
                        serializeWithoutEmptyTrailingParagraph(
                          view.state.doc,
                          ctx.get(serializerCtx),
                        ),
                      )
                    : null
                editSessionRef.current = session
                editSessionByDocRef.current.set(
                  view.state.doc,
                  session == null
                    ? null
                    : { session, markdown: session.initialMarkdown },
                )
                return {
                  update: (nextView, previousState) => {
                    if (previousState.doc.eq(nextView.state.doc)) return
                    const session = editSessionRef.current
                    editSessionByDocRef.current.set(
                      nextView.state.doc,
                      session == null
                        ? null
                        : {
                            session,
                            markdown: serializeWithoutEmptyTrailingParagraph(
                              nextView.state.doc,
                              ctx.get(serializerCtx),
                            ),
                          },
                    )
                    // The listener below is delayed and canceled on unmount,
                    // so it can miss the last keystrokes.
                    if (reportChangesImmediately) report(nextView.state.doc)
                  },
                }
              },
            }),
        ),
      )
      crepe.on((listener) => {
        listener.updated((_ctx, doc) => {
          report(doc)
        })
      })
    } else if (onChange) {
      crepe.on((listener) => {
        listener.markdownUpdated((_ctx, markdown) => {
          onChange(markdown)
        })
      })
    }

    crepeRef.current = crepe
    viewModeStoreRef.current = viewModeStore
    return crepe
  })

  // Follows `mode` after the initial render: the Crepe instance itself is
  // only ever created once (see the initial-mode comment above), so later
  // changes have to be pushed onto it imperatively. Controlled mode also
  // waits for lazy initialization before applying a pending mode and focus.
  //
  // This deliberately never dispatches a ProseMirror transaction. Any
  // dispatched transaction — even one that changes no document content —
  // gives every plugin's `appendTransaction` hook a chance to run, and
  // Milkdown's built-in `trailing` plugin (@milkdown/plugin-trailing) uses
  // that hook to insert an empty paragraph whenever the document doesn't
  // already end in one, independent of what triggered the transaction. That
  // turned entering and exiting edit mode into a real, content-changing edit
  // with zero typing. `crepe.setReadonly()` already
  // calls `view.setProps()` below, which alone is enough to make
  // ProseMirror recompute decorations against the store's new value (see
  // view-mode.ts).
  const canFocusOnEdit = focusOnEdit && !loading
  useEffect(() => {
    modeRef.current = mode
    const crepe = crepeRef.current
    if (skipNoopChanges) {
      const initialMarkdown =
        mode === 'edit'
          ? crepe?.editor.status === EditorStatus.Created
            ? getEditorMarkdown(crepe)
            : lastSyncedValueRef.current
          : null
      editSessionRef.current =
        initialMarkdown == null ? null : createEditSession(initialMarkdown)
    }
    viewModeStoreRef.current?.setMode(mode)
    if (crepe == null) return
    const shouldBeReadonly = mode === 'view'
    if (crepe.readonly !== shouldBeReadonly) crepe.setReadonly(shouldBeReadonly)
    if (
      canFocusOnEdit &&
      mode === 'edit' &&
      crepe.editor.status === EditorStatus.Created
    )
      crepe.editor.action((ctx) => {
        const view = ctx.get(editorViewCtx)
        if (focusAtEnd) {
          view.dispatch(
            view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)),
          )
        }
        view.focus()
      })
  }, [canFocusOnEdit, focusAtEnd, mode, skipNoopChanges])

  // Syncs a `defaultValue` that changed externally while in view mode;
  // skipped during editing so a live cursor isn't overwritten, and diffed
  // against the editor's own markdown so its own save-then-refetch is a
  // no-op.
  useEffect(() => {
    if (mode !== 'view') return
    const incoming = defaultValue ?? ''
    if (incoming === lastSyncedValueRef.current) return
    lastSyncedValueRef.current = incoming
    const crepe = crepeRef.current
    if (!crepe || crepe.getMarkdown() === incoming) return
    // Deferred to a microtask: `flush: true` below replaces the whole
    // EditorState, which makes ProseMirror tear down and recreate every
    // plugin view (e.g. the task-mention autocomplete popup's own React
    // root). Doing that synchronously inside this passive effect nests it
    // inside React's own commit for the render that changed `defaultValue`,
    // which logs "Attempted to synchronously unmount a root while React was
    // already rendering". Deferring past that commit avoids the overlap.
    queueMicrotask(() => {
      // flush: true avoids dispatching a transaction, for the same reason
      // setReadonly above does.
      crepe.editor.action(replaceAll(incoming, true))
    })
  }, [defaultValue, mode])

  return <Milkdown />
}

// Default export so `MarkdownEditor` (markdown-editor.tsx) can load this
// module — the milkdown/ProseMirror/micromark editor stack — via
// `React.lazy`, keeping it out of the entry chunk for routes that never
// show an editor.
export default function CrepeEditorRoot(props: CrepeEditorProps) {
  return (
    <MilkdownProvider>
      <ProsemirrorAdapterProvider>
        <CrepeEditor {...props} />
      </ProsemirrorAdapterProvider>
    </MilkdownProvider>
  )
}
