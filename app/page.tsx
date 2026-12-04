import { FirebaseAuthGate } from '@/components/firebase-auth-gate'
import { BusinessManager } from '@/components/business-manager'
import { FirebaseServicesProvider } from '@/lib/firebase-context'

export const dynamic = 'force-dynamic'

export default function Page() {
  return <FirebaseServicesProvider apiKey={process.env.apiKey ?? ''}>
    <FirebaseAuthGate><BusinessManager /></FirebaseAuthGate>
  </FirebaseServicesProvider>
}
