export class EnvioErro extends Error {
  /** `repetir` só quando é certo que a mensagem não saiu e a causa é passageira. */
  constructor(message: string, readonly repetir: boolean) { super(message); }
}
