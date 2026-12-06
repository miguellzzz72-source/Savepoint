"""Espaço publicitário: um único anúncio, discreto, nunca para quem assina.

Não há rede de anúncios integrada. O catálogo abaixo é o ponto de troca: para
usar uma rede de verdade, basta trocar `_pick` por uma chamada ao provedor e
manter o mesmo formato de resposta. O cliente mostra no máximo um por sessão.
"""

import random

from flask import Blueprint, jsonify

from common import current_user_id, plan_of

bp = Blueprint('ads', __name__)

# Texto vem por chave para o cliente traduzir: o servidor não adivinha idioma.
HOUSE_ADS = [
    {
        'id': 'pro',
        'title': 'ad.pro.title',
        'body': 'ad.pro.body',
        'cta': 'ad.pro.cta',
        'href': '/pro',
    },
    {
        'id': 'stats',
        'title': 'ad.stats.title',
        'body': 'ad.stats.body',
        'cta': 'ad.stats.cta',
        'href': '/estatisticas',
    },
    {
        'id': 'invite',
        'title': 'ad.invite.title',
        'body': 'ad.invite.body',
        'cta': 'ad.invite.cta',
        'href': '/explorar',
    },
]


def _pick(exclude=None):
    pool = [ad for ad in HOUSE_ADS if ad['id'] != exclude] or HOUSE_ADS
    return random.choice(pool)


@bp.route('/api/ad')
def ad():
    uid = current_user_id()
    # Assinante não vê anúncio, nem o nosso.
    if uid and plan_of(uid)[1]:
        return jsonify(ad=None)
    return jsonify(ad=_pick())
