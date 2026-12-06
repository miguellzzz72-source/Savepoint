"""Sessão, cadastro, entrada e recuperação de senha."""

import hashlib
import os
import re
import smtplib
import sqlite3
import unicodedata
from email.message import EmailMessage

from flask import Blueprint, current_app, jsonify, session
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from werkzeug.security import check_password_hash, generate_password_hash

import db
from common import create_login, data, err, normalize_language, pro_active, throttle, DEFAULT_LANGUAGE

bp = Blueprint('auth', __name__)

USERNAME = re.compile(r'[\w.]{3,24}')
EMAIL = re.compile(r'[^@\s]+@[^@\s]+\.[^@\s]+')


@bp.route('/api/session')
def current():
    user = db.one(
        'SELECT id, username, email, bio, location, lang, plan, pro_until, '
        'avatar IS NOT NULL has_avatar, banner IS NOT NULL has_banner '
        'FROM users WHERE id=?',
        (session.get('uid', 0),),
    )
    if user:
        # `is_pro` já resolvido: o cliente não repete a regra de expiração.
        user['is_pro'] = pro_active(user)
    return jsonify(user=user)


@bp.route('/api/auth/<action>', methods=['POST'])
def authentication(action):
    payload = data()

    if action in ('register', 'login') and not throttle(action, 20, 900):
        return err('Muitas tentativas. Aguarde e tente novamente.', 429)

    if action == 'register':
        name = unicodedata.normalize('NFKC', str(payload.get('username', ''))).strip()
        email = unicodedata.normalize('NFKC', str(payload.get('email', ''))).strip().lower()
        password = str(payload.get('password', ''))
        if not USERNAME.fullmatch(name) or not EMAIL.fullmatch(email) or not 8 <= len(password) <= 256:
            return err('Use um nome de 3 a 24 caracteres, e-mail válido e senha de pelo menos 8 caracteres.')
        try:
            cursor = db.execute(
                'INSERT INTO users(username, email, password, lang) VALUES (?,?,?,?)',
                (
                    name,
                    email,
                    generate_password_hash(password),
                    normalize_language(payload.get('lang')) or DEFAULT_LANGUAGE,
                ),
            )
            create_login(cursor.lastrowid)
        except sqlite3.IntegrityError:
            return err('Nome de usuário ou e-mail já cadastrado.')

    elif action == 'login':
        # Teclados diferentes produzem acentos compostos ou decompostos;
        # NFKC transforma os dois na mesma forma antes de consultar.
        login_value = unicodedata.normalize('NFKC', str(payload.get('login', ''))).strip()
        user = db.one(
            'SELECT * FROM users WHERE lower(email)=lower(?) OR lower(username)=lower(?)',
            (login_value, login_value),
        )
        if not user or not check_password_hash(user['password'], payload.get('password', '')):
            return err('Credenciais inválidas.', 401)
        create_login(user['id'])

    elif action == 'logout':
        if session.get('sid'):
            db.execute(
                'DELETE FROM login_sessions WHERE token_hash=?',
                (hashlib.sha256(session['sid'].encode()).hexdigest(),),
            )
        session.clear()

    else:
        return err('Operação indisponível.', 404)

    return jsonify(ok=True)


@bp.route('/api/password/forgot', methods=['POST'])
def forgot_password():
    if not throttle('forgot', 5, 900):
        return err('Muitas tentativas. Aguarde e tente novamente.', 429)

    host = os.environ.get('SMTP_HOST')
    base = os.environ.get('PUBLIC_BASE_URL')
    if not host or not base:
        return err('Recuperação de senha não configurada. Contate o administrador.', 503)

    email = str(data().get('email', '')).strip().lower()
    user = db.one('SELECT id, email, password FROM users WHERE email=?', (email,))
    if user:
        token = URLSafeTimedSerializer(current_app.secret_key, salt='password-reset').dumps(
            {'id': user['id'], 'password': user['password']}
        )
        message = EmailMessage()
        message['Subject'] = 'Redefinição de senha — Savepoint'
        message['From'] = os.environ.get('SMTP_FROM', 'no-reply@localhost')
        message['To'] = user['email']
        message.set_content(
            'Para redefinir sua senha, acesse o link abaixo em até uma hora:\n\n'
            + base.rstrip('/') + '/redefinir?token=' + token
            + '\n\nSe você não solicitou, ignore esta mensagem.'
        )
        try:
            with smtplib.SMTP(host, int(os.environ.get('SMTP_PORT', '587')), timeout=10) as smtp:
                if os.environ.get('SMTP_TLS', '1') == '1':
                    smtp.starttls()
                if os.environ.get('SMTP_USER'):
                    smtp.login(os.environ['SMTP_USER'], os.environ.get('SMTP_PASSWORD', ''))
                smtp.send_message(message)
        except (OSError, smtplib.SMTPException):
            current_app.logger.exception('E-mail de recuperação não enviado')

    return jsonify(ok=True)


@bp.route('/api/password/reset', methods=['POST'])
def reset_password():
    payload = data()
    password = str(payload.get('password', ''))
    if not 8 <= len(password) <= 256:
        return err('A senha deve ter entre 8 e 256 caracteres.')

    try:
        ticket = URLSafeTimedSerializer(current_app.secret_key, salt='password-reset').loads(
            str(payload.get('token', '')), max_age=3600
        )
    except (BadSignature, SignatureExpired):
        return err('Link inválido ou expirado.')

    user = db.one('SELECT password FROM users WHERE id=?', (ticket.get('id'),))
    if not user or user['password'] != ticket.get('password'):
        return err('Link inválido ou já utilizado.')

    db.execute('UPDATE users SET password=? WHERE id=?', (generate_password_hash(password), ticket['id']))
    db.execute('DELETE FROM login_sessions WHERE user_id=?', (ticket['id'],))
    return jsonify(ok=True)
