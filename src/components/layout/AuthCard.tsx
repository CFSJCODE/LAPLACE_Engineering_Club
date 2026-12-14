import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'

export function AuthCard({ title, description, children, aside }: { title: string; description?: React.ReactNode; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    // Sem conteúdo lateral (site público), o cartão fica centralizado na página.
    <div
      className={
        aside
          ? 'mx-auto grid w-full max-w-[1000px] gap-6 px-4 py-10 sm:px-6 sm:py-16 md:grid-cols-[minmax(0,480px)_minmax(0,1fr)] md:items-start'
          : 'mx-auto grid w-full max-w-[528px] gap-6 px-4 py-10 sm:px-6 sm:py-16'
      }
    >
      <Card className="animate-pop-in">
        <CardHeader>
          <CardTitle className="text-2xl">{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
      {aside}
    </div>
  )
}
