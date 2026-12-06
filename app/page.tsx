import { FirebaseAuthGate } from '@/components/firebase-auth-gate'
import { BusinessManager } from '@/components/business-manager'
import { FirebaseServicesProvider } from '@/lib/firebase-context'

export const dynamic = 'force-dynamic'

export default function Page() {
  const apiKey =
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY ??
    process.env.FIREBASE_API_KEY ??
    process.env.apiKey ??
    ''
  return <FirebaseServicesProvider apiKey={apiKey}>
    <FirebaseAuthGate><BusinessManager /></FirebaseAuthGate>
  </FirebaseServicesProvider>
}
