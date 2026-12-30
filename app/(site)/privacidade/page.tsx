import Link from "next/link"

export const metadata = { title: "Política de Privacidade" }

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="pt-4 text-xl font-semibold text-foreground">{titulo}</h2>
      {children}
    </section>
  )
}

export default function PrivacidadePage() {
  return (
    <article className="mx-auto max-w-3xl space-y-4 px-4 py-16 text-muted-foreground">
      <h1 className="text-4xl font-semibold text-foreground">Política de Privacidade</h1>
      <p className="text-sm">Última atualização: 29 de dezembro de 2026</p>
      <p>
        Dados de membros de igrejas revelam convicção religiosa, que a Lei Geral de Proteção de Dados (Lei 13.709/2018)
        classifica como dado pessoal sensível. Por isso, o Cada Ovelha trata essas informações apenas para a gestão da igreja
        contratante. As responsabilidades de cada parte estão nos{" "}
        <Link href="/termos" className="text-primary underline">Termos de Serviço e Responsabilidade</Link>.
      </p>

      <Secao titulo="O que coletamos">
        <ul className="ml-5 list-disc space-y-2">
          <li>
            <strong>Dados dos membros</strong>, cadastrados pela igreja: nome, contato, endereço, datas (nascimento,
            batismo, membresia), cargo, ministérios, visitas pastorais, contribuições, certificados, a célula que
            frequentam, com a presença em cada reunião, as escolas da igreja que cursam (turma, presença nas aulas e
            conclusão) e a família de que fazem parte na igreja (quem é cônjuge, filho ou outro parente).
          </li>
          <li>
            <strong>Visitantes de células</strong>, lançados pelo líder: nome e, se informado, telefone.
          </li>
          <li><strong>Dados dos usuários do sistema</strong>: nome, e-mail e função na igreja.</li>
          <li><strong>Dados técnicos</strong> necessários para o login e a segurança da conta.</li>
          <li>
            <strong>Histórico de alterações</strong>: quem cadastrou, editou ou excluiu algo no sistema, e quando (por
            exemplo, &quot;Editou o cadastro de Fulano&quot;). Fica guardado por 12 meses.
          </li>
        </ul>
      </Secao>

      <Secao titulo="Onde os dados ficam">
        <ul className="ml-5 list-disc space-y-2">
          <li>Os dados da igreja e dos membros ficam num banco de dados PostgreSQL da Neon, hospedado em São Paulo, Brasil.</li>
          <li>
            O login é feito pelo Clerk, empresa dos Estados Unidos. Ele trata o nome, o e-mail e a senha dos usuários do
            sistema e dos membros que entram no portal do membro (os demais dados dos membros não passam pelo Clerk). Há,
            portanto, transferência internacional desses dados de login, com as garantias contratuais do fornecedor.
          </li>
          <li>
            Para pôr a igreja e as células no mapa, o endereço digitado (rua, número, bairro, cidade e CEP, sem nome de
            pessoa) é consultado no Nominatim, do OpenStreetMap, e na BrasilAPI. Para os membros, só o bairro e a cidade
            são consultados. As imagens do mapa vêm do OpenStreetMap.
          </li>
          <li>A logo da igreja fica guardada no nosso banco de dados (logos enviadas antes de novembro de 2026 ficaram no Clerk).</li>
          <li>
            Um cookie lembra no aparelho a última igreja aberta, para a tela de entrada mostrar o nome e a logo dela. Ele não
            dá acesso a nenhum dado; para apagá-lo, use &quot;Não é a sua igreja?&quot; na tela de entrada.
          </li>
        </ul>
      </Secao>

      <Secao titulo="Como protegemos">
        <ul className="ml-5 list-disc space-y-2">
          <li>Conexão criptografada (HTTPS) entre o navegador, o servidor e o banco de dados.</li>
          <li>Isolamento entre igrejas: cada consulta é limitada à igreja do usuário logado.</li>
          <li>
            Controle de acesso por função, aplicado no servidor: o que a função não pode ver nem chega ao navegador. Os
            dados financeiros só vão para o administrador e a tesouraria.
          </li>
          <li>
            Endereços, mapa e anotações de visitas pastorais só vão para o administrador, a secretaria e o pastor. O líder de
            célula recebe apenas as pessoas da sua célula, sem posição no mapa. A tesouraria recebe só os nomes, sem
            endereço nem contato. A secretaria ou o pastor de uma filial pode ficar restrito aos dados dela.
          </li>
          <li>
            No mapa de membros, o pino fica numa posição aproximada do bairro, não na casa. Só a casa onde a célula se
            reúne é marcada no ponto exato.
          </li>
          <li>Validação no servidor de todas as informações enviadas pelos formulários.</li>
          <li>
            Histórico de alterações: o administrador da igreja vê quem cadastrou, editou ou excluiu cada informação, e
            quando. Ninguém consegue apagar esse histórico pelo sistema; ele é removido automaticamente depois de 12
            meses.
          </li>
          <li>
            Cópia de segurança semanal de todo o banco de dados, feita na própria Neon, no Brasil. Guardamos as quatro
            últimas (cerca de um mês); as mais antigas são apagadas automaticamente.
          </li>
        </ul>
      </Secao>

      <Secao titulo="Portal do membro">
        <p>
          Quando a secretaria libera, o membro entra no portal com o e-mail do cadastro (confirmado por um código enviado a
          ele) e vê os próprios dados, a carteirinha, a célula com a sua presença, as escolas, os certificados emitidos e a
          agenda da igreja. Pais (responsável ou cônjuge na família) veem também os filhos menores de 18 anos. O membro não vê
          dados de outras pessoas, além do nome dos líderes da sua célula, nem dízimos, ofertas ou qualquer dado financeiro.
          Se a igreja escolher, o portal mostra também o nome e o dia do aniversário dos membros ativos do mês e os nomes
          dos colegas de célula, sem idade, contato ou endereço. Pelo portal, o membro pode pedir a correção do telefone,
          do e-mail, do endereço ou de outro dado; a secretaria confere antes de mudar o cadastro. A secretaria pode cortar
          o acesso a qualquer momento, e o corte vale na hora.
        </p>
      </Secao>

      <Secao titulo="Controle da plataforma">
        <p>
          Para segurança e suporte, a equipe do Cada Ovelha vê a lista de igrejas cadastradas, com nome, cidade, CNPJ, telefone, nome
          e e-mail do administrador e a quantidade de membros, sem abrir os cadastros dos membros. Ela pode usar esse contato para
          dar boas-vindas e ajudar no uso do sistema. Ela pode bloquear ou apagar
          uma igreja cadastrada indevidamente (por exemplo, por outra pessoa usando o nome de uma igreja), e cada uma dessas
          ações fica registrada. Quando uma igreja se cadastra, a equipe recebe um aviso pelo Telegram só com o nome dela. O CNPJ de uma igreja só pode ser usado uma vez no Cada Ovelha.
        </p>
      </Secao>

      <Secao titulo="Página pública da carteirinha">
        <p>
          O QR Code da carteirinha abre uma página pública para conferir a membresia. Ela mostra somente o nome, a igreja,
          a situação, o cargo, a congregação e a data de membresia. Telefone, endereço, e-mail e demais dados nunca
          aparecem nessa página.
        </p>
      </Secao>

      <Secao titulo="Compartilhamento">
        <p>
          Não vendemos nem compartilhamos dados para publicidade. Os dados só são acessados pelos fornecedores
          necessários para o serviço funcionar (hospedagem, banco de dados, login e localização no mapa), sempre para essa
          finalidade.
        </p>
      </Secao>

      <Secao titulo="Seus direitos">
        <p>
          O titular pode pedir acesso, correção, portabilidade ou exclusão dos seus dados à secretaria da sua igreja, que é
          a responsável por eles, ou pelo nosso canal de atendimento. O administrador da igreja pode exportar todos os
          dados a qualquer momento em Configurações › Dados.
        </p>
      </Secao>

      <p className="pt-6 text-sm">Texto modelo: revise com seu jurídico antes de publicar.</p>
    </article>
  )
}
