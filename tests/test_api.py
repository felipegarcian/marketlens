import pytest
from fastapi.testclient import TestClient

from retorno5d import entrenar


@pytest.fixture
def cliente(crudo_sintetico, tmp_path, monkeypatch):
    for activo in ("ecopetrol", "bancolombia"):
        entrenar.guardar(entrenar.entrenar(activo, "ridge", crudo=crudo_sintetico), tmp_path)
    import app as modulo_app

    monkeypatch.setattr(modulo_app, "CARPETA_MODELOS", tmp_path)
    import joblib
    monkeypatch.setattr(modulo_app, "PAQUETES", {
        p["activo"]: p for p in (joblib.load(r) for r in tmp_path.glob("modelo_*.joblib"))
    })
    monkeypatch.delenv("API_KEY", raising=False)
    return TestClient(modulo_app.app)


def test_inicio(cliente):
    r = cliente.get("/")
    assert r.status_code == 200
    assert set(r.json()["activos"]) == {"ecopetrol", "bancolombia"}


def test_pronostico(cliente):
    r = cliente.get("/pronostico/ecopetrol", params={"nivel": 0.9})
    assert r.status_code == 200
    d = r.json()
    assert d["intervalo"]["inferior"] < d["retorno_esperado"] < d["intervalo"]["superior"]
    assert "senal_validada" in d["backtest"]


def test_pronostico_activo_inexistente(cliente):
    assert cliente.get("/pronostico/nutresa").status_code == 404


def test_nivel_no_disponible(cliente):
    assert cliente.get("/pronostico/ecopetrol", params={"nivel": 0.5}).status_code == 422


def test_predecir_y_rango(cliente):
    variables = {"ret_activo_5d": 0.01, "vol_activo_20d": 0.02, "ret_wti_5d": 5.0,
                 "ret_usdcop_5d": 0.0, "curva_10y_2y": 0.3}
    r = cliente.post("/predecir/bancolombia", json={"variables": variables})
    assert r.status_code == 200
    assert "ret_wti_5d" in r.json()["variables_fuera_de_rango"]


def test_predecir_faltan_variables(cliente):
    r = cliente.post("/predecir/ecopetrol", json={"variables": {"ret_activo_5d": 0.0}})
    assert r.status_code == 422


def test_clave_api(cliente, monkeypatch):
    monkeypatch.setenv("API_KEY", "secreto-de-prueba")
    assert cliente.get("/pronostico/ecopetrol").status_code == 401
    ok = cliente.get("/pronostico/ecopetrol", headers={"X-API-Key": "secreto-de-prueba"})
    assert ok.status_code == 200


# ---------------------------------------------------------------- Agente (proveedor LLM simulado)

class _Obj:
    def __init__(self, **kw):
        self.__dict__.update(kw)


def _respuesta(content=None, tool_calls=None):
    return _Obj(choices=[_Obj(message=_Obj(content=content, tool_calls=tool_calls))])


class _ClienteFalso:
    """Primera llamada: pide la herramienta; segunda: responde con lo que recibió."""

    def __init__(self, herramienta, argumentos):
        self.llamadas = []
        self.plan = [
            _respuesta(tool_calls=[_Obj(id="t1", function=_Obj(name=herramienta, arguments=argumentos))]),
            None,
        ]
        self.chat = _Obj(completions=_Obj(create=self._crear))

    def _crear(self, **kw):
        self.llamadas.append(kw)
        siguiente = self.plan.pop(0)
        if siguiente is None:
            resultado = kw["messages"][-1]["content"]
            return _respuesta(content="Resultado de la herramienta: " + resultado)
        return siguiente


@pytest.fixture
def agente_falso(cliente, monkeypatch):
    import app as modulo_app

    def preparar(herramienta, argumentos='{"activo": "ecopetrol"}'):
        falso = _ClienteFalso(herramienta, argumentos)
        monkeypatch.setenv("GROQ_API_KEY", "clave-de-prueba")
        monkeypatch.setattr(modulo_app, "crear_cliente", lambda clave: falso)
        return falso
    return preparar


def _preguntar(cliente, texto):
    return cliente.post("/agente", json={"mensajes": [{"rol": "usuario", "contenido": texto}]})


def test_agente_sin_clave(cliente, monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.delenv("AGENTE_API_KEY", raising=False)
    assert _preguntar(cliente, "hola").status_code == 503


def test_agente_apagado(cliente, monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "x")
    monkeypatch.setenv("AGENTE_ACTIVO", "false")
    assert _preguntar(cliente, "hola").status_code == 503


def test_agente_usa_proyeccion(cliente, agente_falso):
    falso = agente_falso("consultar_proyeccion")
    r = _preguntar(cliente, "¿Cuál es la proyección de Ecopetrol?")
    assert r.status_code == 200
    assert '"nivel": 0.9' in r.json()["respuesta"]
    assert "precio_rango" in r.json()["respuesta"]
    # Las instrucciones van como mensaje de sistema y se ofrecen las dos herramientas.
    primera = falso.llamadas[0]
    assert primera["messages"][0]["role"] == "system"
    assert {h["function"]["name"] for h in primera["tools"]} == {"consultar_proyeccion", "consultar_desempeno"}


def test_agente_usa_desempeno(cliente, agente_falso):
    agente_falso("consultar_desempeno", '{"activo": "bancolombia"}')
    r = _preguntar(cliente, "¿Qué tan confiable es el modelo de Bancolombia?")
    assert r.status_code == 200
    assert "por_volatilidad" in r.json()["respuesta"]


def test_agente_activo_invalido_no_rompe(cliente, agente_falso):
    agente_falso("consultar_proyeccion", '{"activo": "nutresa"}')
    r = _preguntar(cliente, "¿Y Nutresa?")
    assert r.status_code == 200
    assert "error" in r.json()["respuesta"]


def test_agente_valida_ultimo_mensaje(cliente, monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "x")
    r = cliente.post("/agente", json={"mensajes": [{"rol": "agente", "contenido": "hola"}]})
    assert r.status_code == 422


def test_analisis(cliente):
    d = cliente.get("/analisis/ecopetrol").json()
    assert d["resumen"]["nivel"] == 0.9
    assert {g["regimen"] for g in d["por_volatilidad"]} == {"baja", "media", "alta"}
    assert len(d["serie"]["fechas"]) == d["resumen"]["dias_prueba"]


def test_pronostico_por_defecto_es_90(cliente):
    d = cliente.get("/pronostico/bancolombia").json()
    assert d["intervalo"]["nivel"] == 0.9
    assert d["precio_rango"]["inferior"] < d["precio_base"] < d["precio_rango"]["superior"]


def test_agente_en_ingles(cliente, agente_falso):
    falso = agente_falso("consultar_proyeccion")
    r = cliente.post("/agente", json={"idioma": "en", "mensajes": [{"rol": "usuario", "contenido": "What is the forecast?"}]})
    assert r.status_code == 200
    assert "LANGUAGE OVERRIDE" in falso.llamadas[0]["messages"][0]["content"]


def test_agente_idioma_invalido(cliente, agente_falso):
    agente_falso("consultar_proyeccion")
    r = cliente.post("/agente", json={"idioma": "fr", "mensajes": [{"rol": "usuario", "contenido": "hola"}]})
    assert r.status_code == 422


# ---------------------------------------------------------------- Proveedor del LLM

def _limpiar_proveedor(monkeypatch):
    for var in ("AGENTE_URL", "AGENTE_API_KEY", "GROQ_API_KEY", "AGENTE_TIMEOUT"):
        monkeypatch.delenv(var, raising=False)


def test_proveedor_por_defecto_es_groq(monkeypatch):
    import app as modulo_app
    _limpiar_proveedor(monkeypatch)
    monkeypatch.setenv("GROQ_API_KEY", "clave-groq")
    assert modulo_app.clave_proveedor() == "clave-groq"
    cliente_llm = modulo_app.crear_cliente(modulo_app.clave_proveedor())
    assert str(cliente_llm.base_url).startswith("https://api.groq.com/openai/v1")
    assert cliente_llm.timeout == 30
    if "gpt-oss" in modulo_app.MODELO_AGENTE:
        assert modulo_app.parametros_extra() == {"reasoning_effort": "low"}


def test_proveedor_compatible_con_openai(monkeypatch):
    """Otro proveedor (OpenRouter, Ollama, LM Studio...) solo cambia dirección y clave."""
    import app as modulo_app
    _limpiar_proveedor(monkeypatch)
    monkeypatch.setenv("AGENTE_URL", "http://localhost:11434/v1")
    monkeypatch.setenv("AGENTE_API_KEY", "local")
    monkeypatch.setenv("AGENTE_TIMEOUT", "90")
    cliente_llm = modulo_app.crear_cliente(modulo_app.clave_proveedor())
    assert str(cliente_llm.base_url).startswith("http://localhost:11434/v1")
    assert cliente_llm.timeout == 90
    assert modulo_app.parametros_extra() == {}  # reasoning_effort es solo de Groq


def test_agente_acepta_clave_generica(cliente, monkeypatch):
    import app as modulo_app
    _limpiar_proveedor(monkeypatch)
    monkeypatch.setenv("AGENTE_API_KEY", "clave-generica")
    falso = _ClienteFalso("consultar_proyeccion", '{"activo": "ecopetrol"}')
    recibida = []
    monkeypatch.setattr(modulo_app, "crear_cliente", lambda clave: recibida.append(clave) or falso)
    assert _preguntar(cliente, "¿Proyección de Ecopetrol?").status_code == 200
    assert recibida == ["clave-generica"]
    assert falso.llamadas[0]["max_tokens"] == 800


def test_clave_de_groq_no_viaja_a_otro_proveedor(cliente, monkeypatch):
    """Con AGENTE_URL de otro proveedor y solo GROQ_API_KEY, no se usa la clave de Groq."""
    import app as modulo_app
    _limpiar_proveedor(monkeypatch)
    monkeypatch.setenv("GROQ_API_KEY", "clave-groq")
    monkeypatch.setenv("AGENTE_URL", "https://openrouter.ai/api/v1")
    assert modulo_app.clave_proveedor() is None
    recibida = []
    monkeypatch.setattr(modulo_app, "crear_cliente", lambda clave: recibida.append(clave))
    assert _preguntar(cliente, "hola").status_code == 503
    assert recibida == []
