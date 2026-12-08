"use client"

/**
 * Tamagui Toast skin — compact Learnix card.
 * IMPORTANT: use "Npx" strings for layout sizes. Bare numbers map to Tamagui
 * space tokens (e.g. 14 → $14) and blow the toast up to half the screen.
 */
import {
  Toast as ToastBehavior,
  toast,
  useToastItem,
  useToasts,
  type ToastItemRenderProps,
  type ToastListProps,
  type ToastRootProps,
  type ToastT,
  type ToastType,
} from "@tamagui/toast"
import { withStaticProperties } from "@tamagui/core"
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  LoaderCircle,
  X,
} from "lucide-react"
import { isWeb, XStack, YStack } from "tamagui"

/** Soft Learnix accents — primary matches mobile Learn cards (`colors.primary`). */
const TYPE_UI: Record<
  ToastType,
  {
    accent: string
    Icon: typeof CheckCircle2
  }
> = {
  default: { accent: "#7DD3FC", Icon: CheckCircle2 },
  success: { accent: "#7DD3FC", Icon: CheckCircle2 },
  warning: { accent: "#F59E0B", Icon: AlertTriangle },
  error: { accent: "#EF4444", Icon: AlertCircle },
  info: { accent: "#7DD3FC", Icon: Info },
  loading: { accent: "#94A3B8", Icon: LoaderCircle },
}

function ToastContent({ toast: t }: { toast: ToastT }) {
  const { handleClose } = useToastItem()
  const { closeButton } = useToasts()
  const dismissible = t.dismissible !== false
  const ui = TYPE_UI[t.type ?? "default"] ?? TYPE_UI.default
  const TypeIcon = ui.Icon

  const title = typeof t.title === "function" ? t.title() : t.title
  const description =
    typeof t.description === "function" ? t.description() : t.description

  return (
    <>
      <XStack alignItems="flex-start" gap="10px" width="100%">
        <YStack
          width="32px"
          height="32px"
          borderRadius="8px"
          alignItems="center"
          justifyContent="center"
          backgroundColor="#f8fafc"
          flexShrink={0}
        >
          {t.icon ? (
            t.icon
          ) : (
            <TypeIcon size={16} color="#475569" strokeWidth={2.25} />
          )}
        </YStack>

        <YStack flex={1} gap="2px" minWidth={0} paddingRight="4px">
          {title ? (
            <ToastBehavior.Title
              fontWeight="600"
              fontSize="14px"
              lineHeight="20px"
              color="#0f172a"
              numberOfLines={2}
            >
              {title}
            </ToastBehavior.Title>
          ) : null}
          {description ? (
            <ToastBehavior.Description
              fontSize="13px"
              lineHeight="18px"
              color="#64748b"
              numberOfLines={3}
            >
              {description}
            </ToastBehavior.Description>
          ) : null}
          {t.action ? (
            <button
              type="button"
              className="mt-1.5 inline-flex w-fit cursor-pointer items-center rounded-md bg-sky-50 px-2 py-1 text-[11px] font-medium text-sky-700 ring-1 ring-inset ring-sky-100 transition-colors hover:bg-sky-100 hover:text-sky-800"
              onClick={(e) => {
                t.action?.onClick?.(e)
                if (!e.defaultPrevented) handleClose()
              }}
            >
              {t.action.label}
            </button>
          ) : null}
        </YStack>
      </XStack>

      {isWeb && closeButton && dismissible ? (
        <button
          type="button"
          aria-label="Close"
          className="absolute right-2 top-2 z-[2] flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-slate-400 opacity-50 transition-colors hover:bg-slate-100 hover:text-slate-700 hover:opacity-100"
          onClick={handleClose}
        >
          <X size={14} strokeWidth={2} />
        </button>
      ) : null}
    </>
  )
}

const renderStyledToast = ({ toast: t, index }: ToastItemRenderProps) => {
  const ui = TYPE_UI[t.type ?? "default"] ?? TYPE_UI.default
  return (
    <ToastBehavior.Item
      key={t.id}
      toast={t}
      index={index}
      position="relative"
      backgroundColor="#ffffff"
      borderColor="#E5E7EB"
      borderWidth={1}
      borderLeftWidth={2}
      borderLeftColor={ui.accent}
      borderRadius="12px"
      paddingTop="12px"
      paddingBottom="12px"
      paddingLeft="14px"
      paddingRight="32px"
      width="380px"
      alignItems="stretch"
      justifyContent="flex-start"
      shadowColor="rgba(15, 23, 42, 0.10)"
      shadowOffset={{ width: 0, height: 6 }}
      shadowRadius={16}
      overflow="hidden"
    >
      <ToastContent toast={t} />
    </ToastBehavior.Item>
  )
}

function ToastList(props: ToastListProps) {
  return <ToastBehavior.List renderItem={renderStyledToast} {...props} />
}

function ToastRoot({ children, ...props }: ToastRootProps) {
  return (
    <ToastBehavior closeButton expand={false} toastHeight={64} {...props}>
      {children}
    </ToastBehavior>
  )
}

export const Toast = withStaticProperties(ToastRoot, {
  Viewport: ToastBehavior.Viewport,
  List: ToastList,
  Item: ToastBehavior.Item,
  Title: ToastBehavior.Title,
  Description: ToastBehavior.Description,
  Close: ToastBehavior.Close,
  Action: ToastBehavior.Action,
  Icon: ToastBehavior.Icon,
})

export { toast, useToastItem, useToasts }
export type { ToastT }
