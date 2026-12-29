/** Cria um elemento. Texto sempre entra como texto, nunca como HTML: nome de meta não vira código. */
export function el(tag, props = {}, ...filhos) {
  const no = document.createElement(tag);
  for (const [nome, valor] of Object.entries(props)) {
    if (valor === undefined || valor === null || valor === false) continue;
    if (nome.startsWith('on')) no.addEventListener(nome.slice(2), valor);
    else if (nome === 'vars') for (const [v, x] of Object.entries(valor)) no.style.setProperty(v, x);
    else if (nome === 'value') no.value = valor;
    else no.setAttribute(nome, valor === true ? '' : valor);
  }
  no.append(...filhos.flat().filter((f) => f !== null && f !== undefined && f !== false));
  return no;
}

export const achar = (id) => document.getElementById(id);
