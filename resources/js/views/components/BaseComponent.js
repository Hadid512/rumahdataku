export class BaseComponent {
  constructor(data = {}) {
    this.data = data;
  }

  render() {
    return this.template();
  }

  template() {
    throw new Error("Method template() harus diimplementasikan.");
  }
}
