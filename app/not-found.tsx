import Link from "@/lib/navigation";
export default function NotFound() {
  return (
    <main id="conteudo" className="message-page">
      <span className="eyebrow">404</span>
      <h1>
        Este espaço
        <br />
        não foi encontrado.
      </h1>
      <p>A página pode ter sido removida ou ainda não estar publicada.</p>
      <Link className="text-link" href="/">
        Voltar à página inicial
      </Link>
    </main>
  );
}
