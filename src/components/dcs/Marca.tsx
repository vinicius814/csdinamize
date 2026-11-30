/** Marca oficial: proporções originais e respiro mínimo equivalente à altura do I. */
import logo from "../../../public/marca/dinamize-logo.png.asset.json";
import monocromatico from "../../../public/marca/dinamize-logo-monocromatico.png.asset.json";
import lettering from "../../../public/marca/dinamize-lettering.png.asset.json";
import letteringInvertido from "../../../public/marca/dinamize-lettering-invertido.png.asset.json";
import { Link } from "@tanstack/react-router";
import { SUBTITULO } from "@/lib/versao";
import { SeloBeta, SeloEcommerce } from "./Ajuda";

/** Lettering oficial, reservado à aplicação compacta do menu. */
export function Simbolo({
  className = "w-16",
  escuro = false,
}: {
  className?: string;
  escuro?: boolean;
}) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center p-2 ${className}`}>
      <img
        src={escuro ? letteringInvertido.url : lettering.url}
        alt="Dinamize"
        width={8099}
        height={1293}
        className="block h-auto w-full object-contain"
      />
    </span>
  );
}

export function Marca({
  compacta,
  sub = SUBTITULO,
  escuro,
  semSegmento,
  comLink,
}: {
  compacta?: boolean;
  sub?: string;
  escuro?: boolean;
  semSegmento?: boolean;
  /** Torna só o logotipo um link para a Visão geral; os selos ficam como controles irmãos. */
  comLink?: boolean;
}) {
  const ROTULO_LINK = "Dinamize CS — visão geral";
  if (compacta)
    return comLink ? (
      <Link to="/dcs" aria-label={ROTULO_LINK}>
        <Simbolo escuro={escuro ?? false} />
      </Link>
    ) : (
      <Simbolo escuro={escuro ?? false} />
    );
  const imagem = (
    <img
          src={escuro ? monocromatico.url : logo.url}
          alt="Dinamize"
          width={escuro ? 418 : 2658}
          height={escuro ? 214 : 1363}
          className="block h-auto w-full object-contain"
        />
  );
  return (
    <span className="flex min-w-0 items-center leading-tight">
      {comLink ? (
        <Link to="/dcs" aria-label={ROTULO_LINK} className="inline-flex w-[88px] shrink-0 items-center justify-center p-3">
          {imagem}
        </Link>
      ) : (
        <span className="inline-flex w-[88px] shrink-0 items-center justify-center p-3">{imagem}</span>
      )}
      <span className="flex min-w-0 max-w-32 flex-col items-start pr-3">
        <SeloBeta escuro={escuro} />
        <span
          title={sub}
          className={`block max-w-full truncate text-xs ${escuro ? "text-white/70" : "text-muted-foreground"}`}
        >
          {sub}
        </span>
        {!semSegmento && <SeloEcommerce escuro={escuro} />}
      </span>
    </span>
  );
}
