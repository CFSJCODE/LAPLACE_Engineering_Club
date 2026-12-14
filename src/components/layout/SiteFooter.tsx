export function SiteFooter() {
  return (
    <footer className="border-t border-ink-line bg-azul-950">
      <div className="mx-auto grid max-w-[1200px] gap-6 px-4 py-10 sm:px-6 md:grid-cols-[auto_1fr] md:items-end md:gap-16">
        <div className="flex flex-col gap-3">
          <img src="/brand/Laplace-Inversa.svg" alt="Laplace Engineering Club" width={172} height={33} className="h-8 w-auto self-start" />
          <p className="text-sm text-ink-muted">A engenharia se encontra na bancada.</p>
        </div>
        <p className="max-w-[62ch] text-xs leading-relaxed text-ink-muted">
          Projeto conceitual em demonstração. Preços são hipóteses de teste e não há operação comercial ativa, endereço ou
          disponibilidade real.
        </p>
      </div>
    </footer>
  )
}
