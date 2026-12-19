"""Private operator console. No public endpoint, no credential output or account updates."""
import getpass
import http.client
import json
import sys
import uuid

PROJECT = "lydxhwudfbfpcgftvrkp"
ROLES = ("new", "free", "pro", "ultra", "history")


def create(role, key, password):
    if role not in ROLES or not key.startswith("sb_secret_") or len(password) < 16:
        raise ValueError
    body = dict(email=f"int2-{role}@example.test", password=password,
                email_confirm=role != "new", app_metadata={"int2": role},
                user_metadata={"onb1": str(uuid.uuid4())} if role == "new" else {})
    connection = http.client.HTTPSConnection(PROJECT + ".supabase.co", timeout=15)
    try:
        connection.request("POST", "/auth/v1/admin/users", json.dumps(body),
                           {"apikey": key, "Content-Type": "application/json"})
        response = connection.getresponse()
        if response.status not in (200, 201):
            raise RuntimeError
        user = json.loads(response.read())
        if user["email"] != body["email"] or user["app_metadata"]["int2"] != role:
            raise RuntimeError
    finally:
        connection.close()


if __name__ == "__main__":
    if not sys.stdin.isatty() or len(sys.argv) != 3 or sys.argv[1] != "--approved-staging" or sys.argv[2] not in ROLES:
        sys.exit("Se requiere aprobación de Staging y un rol de prueba.")
    if input("Confirmá el ID de Staging tras verificar la migración aprobada. ") != PROJECT:
        sys.exit("Destino incorrecto.")
    try:
        secret = getpass.getpass("Clave privada exclusiva de Staging: ")
        pw = getpass.getpass("Contraseña sintética única de 16 caracteres o más: ")
        if pw != getpass.getpass("Repetir contraseña: "):
            raise ValueError
        create(sys.argv[2], secret, pw)
    except Exception:
        sys.exit("Alta no confirmada. Verificar Auth antes de continuar. Sin reintento automático.")
    print("Identidad de prueba creada.")
