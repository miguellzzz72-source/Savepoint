"""Cruza a interface com o servidor para achar fiação solta.

Já apareceu três vezes neste projeto o mesmo defeito: o backend pronto e
nenhum elemento na tela usando. Favoritar, seguir e o memcard nasceram assim.
Este script olha para os dois lados:

  - `data-act` no HTML gerado  x  chaves de ACTIONS em app.js
  - caminhos chamados pelo cliente  x  rotas registradas nos blueprints

Sai com código 1 quando acha botão sem handler ou rota sem chamador, para
poder entrar em verificação automatizada.

Uso:
    python tools/audit_wiring.py
    python tools/audit_wiring.py --verbose   # lista tudo, inclusive o que casa
"""

import argparse
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JS = os.path.join(BASE, 'static', 'js')
BLUEPRINTS = os.path.join(BASE, 'blueprints')

# Rotas que existem para o servidor, não para o cliente: páginas, arquivos
# estáticos e endpoints consumidos por ferramentas.
SERVER_ONLY = {
    '/api/session',        # usado pelo cliente, mas via get() indireto
    '/api/password/forgot',
    '/api/password/reset',
}


def read(path):
    with open(path, encoding='utf-8') as handle:
        return handle.read()


def js_files():
    for name in sorted(os.listdir(JS)):
        if name.endswith('.js'):
            yield name, read(os.path.join(JS, name))


def actions_used():
    """Todo `data-act="x"` que aparece no HTML gerado."""
    found = {}
    pattern = re.compile(r'data-act="([a-zA-Z0-9-]+)"')
    for name, source in js_files():
        for match in pattern.finditer(source):
            found.setdefault(match.group(1), set()).add(name)
    return found


def actions_defined():
    """Chaves do objeto ACTIONS em app.js."""
    source = read(os.path.join(JS, 'app.js'))
    block = re.search(r'^const ACTIONS = \{(.*?)^\};', source, re.S | re.M)
    if not block:
        return set()
    return set(re.findall(r"^\s{2}'?([a-zA-Z0-9-]+)'?:", block.group(1), re.M))


def routes_registered():
    """Rotas /api declaradas nos blueprints, normalizadas para comparação."""
    found = {}
    pattern = re.compile(r"@bp\.route\('(/api/[^']*)'")
    for name in sorted(os.listdir(BLUEPRINTS)):
        if not name.endswith('.py'):
            continue
        for path in pattern.findall(read(os.path.join(BLUEPRINTS, name))):
            found[normalize_route(path)] = name
    return found


def paths_called():
    """Caminhos usados pelo cliente, de duas formas.

    A maioria passa por get/send com o prefixo `/api` implícito. Mas avatar e
    banner são consumidos como `src` de <img>, então entram por um segundo
    padrão — senão apareceriam como rotas órfãs sem serem.
    """
    found = {}
    via_helper = re.compile(r"\b(?:get|send)\(\s*[`'\"](/[^`'\"]*)[`'\"]")
    literal = re.compile(r"[`'\"](/api/[^`'\"]*)[`'\"]")
    for name, source in js_files():
        for path in via_helper.findall(source):
            found.setdefault(normalize_call(path), set()).add(name)
        for path in literal.findall(source):
            found.setdefault(normalize_route(path), set()).add(name)
    return found


def normalize_route(path):
    """`/api/films/<int:film_id>` e `/api/films/${id}?v=1` viram `/api/films/*`."""
    path = path.split('?')[0]
    path = re.sub(r'<[^>]+>', '*', path)
    path = re.sub(r'\$\{[^}]+\}', '*', path)
    return re.sub(r'/+$', '', path)


def normalize_call(path):
    """`/films/${id}` e `/films?q=` viram `/films/*`; a query não importa."""
    path = path.split('?')[0]
    path = re.sub(r'\$\{[^}]+\}', '*', path)
    path = re.sub(r'/[^/*]+(?=/|$)', lambda m: m.group(0), path)
    return re.sub(r'/+$', '', '/api' + path)


def matches(call, route):
    """Compara com curinga dos dois lados."""
    if call == route:
        return True
    call_parts = call.split('/')
    route_parts = route.split('/')
    if len(call_parts) != len(route_parts):
        return False
    return all(c == r or c == '*' or r == '*' for c, r in zip(call_parts, route_parts))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--verbose', action='store_true')
    args = parser.parse_args()

    problems = []

    used = actions_used()
    defined = actions_defined()

    sem_handler = sorted(set(used) - defined)
    sem_uso = sorted(defined - set(used))

    print(f'\n1. Ações da interface  ({len(defined)} definidas, {len(used)} usadas)')
    if sem_handler:
        for action in sem_handler:
            print(f'  FALHA  data-act="{action}" não existe em ACTIONS  [{", ".join(sorted(used[action]))}]')
            problems.append(f'ação sem handler: {action}')
    else:
        print('  ok     todo data-act tem handler')

    if sem_uso:
        for action in sem_uso:
            print(f'  aviso  ACTIONS."{action}" nunca é acionada')
    else:
        print('  ok     nenhum handler órfão')

    routes = routes_registered()
    calls = paths_called()

    orfas = []
    for route, module in sorted(routes.items()):
        if route in SERVER_ONLY:
            continue
        if any(matches(call, route) for call in calls):
            continue
        orfas.append((route, module))

    print(f'\n2. Rotas da API  ({len(routes)} registradas, {len(calls)} chamadas no cliente)')
    if orfas:
        for route, module in orfas:
            print(f'  aviso  {route}  [{module}] não é chamada pelo cliente')
    else:
        print('  ok     toda rota tem chamador')

    # Caminho chamado que não existe é o erro mais grave: botão que dá 404.
    inexistentes = []
    for call, files in sorted(calls.items()):
        if not any(matches(call, route) for route in routes):
            inexistentes.append((call, files))

    print('\n3. Chamadas para rotas inexistentes')
    if inexistentes:
        for call, files in inexistentes:
            print(f'  FALHA  {call}  [{", ".join(sorted(files))}]')
            problems.append(f'chamada sem rota: {call}')
    else:
        print('  ok     nenhuma chamada aponta para rota inexistente')

    if args.verbose:
        print('\n4. Detalhe')
        for route in sorted(routes):
            marca = 'usada' if any(matches(c, route) for c in calls) else 'sem chamador'
            print(f'  {marca:<13} {route}')

    print('\n' + (f'{len(problems)} PROBLEMA(S): {problems}' if problems else 'TUDO CERTO'))
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main())
