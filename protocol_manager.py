"""Protocol endpoint management.

The core only deals with :class:`message_utils.Message`.  Protocol adapters
translate wire events and send core messages back to the connection that
produced the event.  Adding another protocol therefore does not require
changing the event/module system.
"""
from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable

import websockets

from logger import Logger


@dataclass
class ProtocolEndpoint:
    id: str
    protocol: str = "onebot_v11"
    host: str = "127.0.0.1"
    port: int = 3001
    path: str = "/"
    enabled: bool = True
    target_groups: list[int | str] = field(default_factory=list)


class OneBotV11Adapter:
    name = "onebot_v11"

    def accepts(self, data: dict[str, Any]) -> bool:
        return ((data.get("post_type") in {"message", "message_sent"}
                 and data.get("message_type") == "group")
                or data.get("post_type") == "notice")

    def normalize(self, data: dict[str, Any], endpoint: ProtocolEndpoint):
        from message_utils import Message
        sender = data.get("sender") or {}
        nickname = sender.get("card") or sender.get("nickname") or ""
        message = Message(data.get("user_id", -1), data.get("message_id"), nickname, data)
        message.protocol = self.name
        message.endpoint_id = endpoint.id
        message.group_id = data.get("group_id")
        return message

    def encode(self, message, group_id=None) -> dict[str, Any]:
        payload = dict(message.payload)
        params = dict(payload.get("params", {}))
        if group_id is not None:
            params["group_id"] = group_id
        payload["params"] = params
        return payload


class ProtocolManager:
    """WebSocket *server* and protocol adapter registry."""
    adapters = {OneBotV11Adapter.name: OneBotV11Adapter()}

    def __init__(self, endpoints: list[dict[str, Any]], message_handler_factory: Callable):
        self.endpoints = [ProtocolEndpoint(**self._clean_endpoint(item, i))
                          for i, item in enumerate(endpoints)]
        self.message_handler_factory = message_handler_factory
        self.sessions: dict[str, set[Any]] = {e.id: set() for e in self.endpoints}
        self.servers = []
        self.logger = Logger()

    @staticmethod
    def _clean_endpoint(item, index):
        item = dict(item or {})
        item.setdefault("id", f"onebot-{index + 1}")
        item.setdefault("protocol", "onebot_v11")
        item.setdefault("host", "127.0.0.1")
        item.setdefault("port", 3001 + index)
        item.setdefault("path", "/")
        item.setdefault("enabled", True)
        item.setdefault("target_groups", [])
        return {k: item[k] for k in ProtocolEndpoint.__dataclass_fields__}

    async def start(self):
        for endpoint in self.endpoints:
            if not endpoint.enabled:
                continue
            if endpoint.protocol not in self.adapters:
                self.logger.warning(f"未启用的协议适配器: {endpoint.protocol}")
                continue
            server = await websockets.serve(
                lambda ws, *args, endpoint=endpoint: self._handle(ws, endpoint), endpoint.host,
                endpoint.port, ping_interval=60, ping_timeout=30)
            self.servers.append(server)
            self.logger.info(f"协议端 {endpoint.id} ({endpoint.protocol}) 监听 {endpoint.host}:{endpoint.port}")
        if not self.servers:
            raise RuntimeError("没有启用的协议端")

    async def _handle(self, websocket, endpoint):
        adapter = self.adapters[endpoint.protocol]
        self.sessions[endpoint.id].add(websocket)
        handler = self.message_handler_factory(websocket, endpoint)
        try:
            async for raw in websocket:
                try:
                    data = json.loads(raw)
                except (TypeError, json.JSONDecodeError):
                    self.logger.warning(f"协议端 {endpoint.id} 收到无效 JSON")
                    continue
                if adapter.accepts(data):
                    endpoint_groups = endpoint.target_groups
                    if endpoint_groups and str(data.get("group_id")) not in {str(g) for g in endpoint_groups}:
                        continue
                    await handler.process_message(data, websocket=websocket, adapter=adapter, endpoint=endpoint)
        except websockets.ConnectionClosed:
            pass
        finally:
            self.sessions[endpoint.id].discard(websocket)

    async def stop(self):
        for server in self.servers:
            server.close()
            await server.wait_closed()
        self.servers.clear()
