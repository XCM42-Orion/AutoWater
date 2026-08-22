"""Backward-compatible entry point for the protocol server."""
import asyncio

import module
from logger import Logger
from message_utils import MessageHandler
from protocol_manager import ProtocolManager


class WebSocketClient:
    """Compatibility name; it now hosts WebSocket protocol endpoints."""
    def __init__(self, endpoints, target_groups=None):
        if isinstance(endpoints, str):
            endpoints = [{"id": "onebot-1", "protocol": "onebot_v11",
                          "target_groups": target_groups or []}]
        self.endpoints = endpoints or [{"id": "onebot-1", "target_groups": target_groups or []}]
        self.module_handler = module.ModuleHandler()
        self.message_handler = None
        self.logger = Logger()
        self.protocol_manager = None

    def _make_handler(self, websocket, endpoint):
        if self.message_handler is not None:
            return self.message_handler
        handler = MessageHandler(websocket, self.module_handler, endpoint.target_groups)
        handler.endpoint = endpoint
        handler.protocol_adapter = ProtocolManager.adapters.get(endpoint.protocol)
        if self.message_handler is None:
            self.message_handler = handler
            self.module_handler.load_module(module.scan_module(), handler)
            handler.start_message_handler()
            from event import EventType
            asyncio.create_task(handler.dispatch_event(EventType.EVENT_INIT, None))
        return handler

    async def connect(self):
        groups = []
        for endpoint in self.endpoints:
            groups.extend(endpoint.get('target_groups', []))
        for endpoint in self.endpoints:
            endpoint['target_groups'] = list(dict.fromkeys(groups))
        self.protocol_manager = ProtocolManager(self.endpoints, self._make_handler)
        await self.protocol_manager.start()
        await asyncio.Future()

    async def stop(self):
        if self.protocol_manager:
            await self.protocol_manager.stop()
        self.module_handler.unload_all()
