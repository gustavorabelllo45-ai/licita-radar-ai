export class EnvioErro extends Error {
  /** `inexistente`: o servidor disse que a caixa de destino não existe. Outras recusas podem ser problema nosso e não condenam o endereço. */
  /** `repetir` só quando é certo que a mensagem não saiu e a causa é passageira. */
  constructor(message: string, readonly repetir: boolean, readonly inexistente = false) { super(message); }
}
