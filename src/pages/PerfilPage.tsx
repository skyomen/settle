import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Camera, ChevronDown, HelpCircle, LogOut, Settings, UserRound } from "lucide-react";
import { useContaDaNuvem } from "@/components/nuvem/sessao";
import { useOutliers } from "@/contexts/OutliersContext";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LogoOutliers } from "@/components/outliers/LogoOutliers";

const CHAVE_FOTO = "settle-foto-perfil";
const PERGUNTAS = [
  ["Como conecto meu banco?", "Em Configurações, em Conexões com os bancos. Você autoriza pelo Open Finance e o Settle lê contas, cartões, faturas e lançamentos sozinho."],
  ["Preciso importar algum arquivo?", "Não. O JSON antigo é opcional, só para quem quer trazer o histórico que já tinha. Fica em Configurações, em Importar e exportar."],
  ["De quanto em quanto tempo os dados atualizam?", "A coleta do banco acontece uma vez por dia. O app mostra os dados mais recentes que já chegaram."],
  ["Posso usar sem conectar banco?", "Pode. Você entra direto na home e lança na mão; conectar depois, quando quiser."],
  ["Meus dados ficam onde?", "Na sua conta, salvos automaticamente. Você pode exportar um arquivo do plano quando quiser, em Configurações."],
] as const;

export function fotoGuardada(): string | null {
  try { return localStorage.getItem(CHAVE_FOTO); } catch { return null; }
}

export default function PerfilPage() {
  const conta = useContaDaNuvem();
  const { estado } = useOutliers();
  const [foto, setFoto] = useState<string | null>(fotoGuardada);
  const [aberta, setAberta] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const nome = conta?.nome || "Seu perfil";
  const exibida = foto || conta?.foto || null;
  const iniciais = nome.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join("").toUpperCase();

  const trocarFoto = (arquivo: File) => {
    const img = new Image();
    img.onload = () => {
      const lado = Math.min(img.width, img.height);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 256;
      canvas.getContext("2d")?.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 256, 256);
      const dados = canvas.toDataURL("image/jpeg", 0.85);
      try { localStorage.setItem(CHAVE_FOTO, dados); } catch { /* sem espaço: vale nesta sessão */ }
      setFoto(dados);
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(arquivo);
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 pb-6 animate-in fade-in slide-in-from-bottom-2 duration-500">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold tracking-tight md:text-[26px]">Perfil</h1>
        <LogoOutliers curta alturaClasse="h-8" className="opacity-90" />
      </div>
      <section className="surface flex flex-col items-center gap-2 p-6 text-center">
        <div className="relative">
          {exibida
            ? <img src={exibida} alt="" className="h-24 w-24 rounded-full object-cover ring-2 ring-primary/40" />
            : <span className="grid h-24 w-24 place-items-center rounded-full bg-brand-gradient font-display text-3xl font-bold text-primary-foreground">{iniciais || <UserRound size={36} aria-hidden />}</span>}
          <button type="button" aria-label="Trocar foto do perfil" onClick={() => input.current?.click()}
            className="absolute -bottom-1 -right-1 grid h-9 w-9 place-items-center rounded-full bg-primary text-primary-foreground shadow">
            <Camera size={16} aria-hidden />
          </button>
          <input ref={input} type="file" accept="image/*" className="hidden"
            onChange={e => { const f = e.target.files?.[0]; if (f) trocarFoto(f); e.target.value = ""; }} />
        </div>
        <p className="font-display text-xl font-semibold">{nome}</p>
        {conta?.email && <p className="txt-corpo text-muted-foreground">{conta.email}</p>}
        {foto && (
          <Button size="sm" variant="ghost" className="rounded-full"
            onClick={() => { try { localStorage.removeItem(CHAVE_FOTO); } catch { /* ok */ } setFoto(null); }}>
            Voltar para a foto do Google
          </Button>
        )}
      </section>

      <section className="surface p-4 md:p-5">
        <h2 className="mb-2 flex items-center gap-2 font-display text-[15px] font-semibold">
          <HelpCircle size={17} className="text-primary" aria-hidden /> Perguntas frequentes
        </h2>
        {PERGUNTAS.map(([pergunta, resposta], i) => (
          <div key={pergunta} className="border-t border-border/70 first:border-t-0">
            <button type="button" aria-expanded={aberta === i} onClick={() => setAberta(aberta === i ? null : i)}
              className="flex w-full items-center justify-between gap-3 py-3 text-left txt-corpo font-medium">
              {pergunta}
              <ChevronDown size={16} aria-hidden className={cn("shrink-0 text-muted-foreground transition-transform", aberta === i && "rotate-180")} />
            </button>
            {aberta === i && <p className="pb-3 txt-corpo leading-relaxed text-muted-foreground">{resposta}</p>}
          </div>
        ))}
      </section>

      <section className="surface p-4 md:p-5">
        <h2 className="mb-1 flex items-center gap-2 font-display text-[15px] font-semibold">
          <UserRound size={17} className="text-primary" aria-hidden /> Conta
        </h2>
        <p className="txt-corpo leading-relaxed text-muted-foreground">
          {conta?.email ? `Você entrou com o Google como ${conta.email}.` : "Você entrou com o Google."}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button asChild className="rounded-full"><Link to="/configuracoes"><Settings size={16} aria-hidden /> Configurações</Link></Button>
          {conta && (
            <Button variant="secondary" className="rounded-full" onClick={() => void conta.sair()}>
              <LogOut size={16} aria-hidden /> Sair
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}
