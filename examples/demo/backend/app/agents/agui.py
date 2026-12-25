"""Serve the graph through AG-UI's own LangGraph endpoint, in the form OmniChatKit reads."""
import asyncio
import logging
from uuid import uuid4

from ag_ui.core import (EventType, RunAgentInput, RunErrorEvent, RunFinishedEvent, RunStartedEvent,
                        TextMessageContentEvent, TextMessageEndEvent, TextMessageStartEvent)
from ag_ui_langgraph import LangGraphAgent
from langchain_core.messages import HumanMessage

from app.agents.context import Run, ask, text_of
from app.utils.llm_factory import Provider, chat_model

logger = logging.getLogger(__name__)
TIME_LIMIT = 300
STEP_LIMIT = 120
# OmniChatKit asks for the title of a new chat on a thread of its own.
TITLE_THREAD = "title_"
FAILED = "The agent could not finish. Check the model and retry."
# Long results that only the model needs. The page shows that the call finished.
QUIET = {"example_search", "catalog_search", "get_a2ui_history"}
SHOWN = {EventType.TEXT_MESSAGE_START, EventType.TEXT_MESSAGE_CONTENT, EventType.TEXT_MESSAGE_END,
         EventType.TOOL_CALL_START, EventType.TOOL_CALL_ARGS, EventType.TOOL_CALL_END, EventType.TOOL_CALL_RESULT}


def without_details(record):
    """Model servers can repeat keys and messages in their errors, so log the type alone."""
    if record.exc_info and record.exc_info[0]:
        record.msg, record.args = "%s (%s)", (record.getMessage(), record.exc_info[0].__name__)
        record.exc_info = None
    return True


logging.getLogger("ag_ui_langgraph.agent").addFilter(without_details)


async def name_chat(llm, input: RunAgentInput, ids: dict):
    """One plain answer from the model, without agents, tools, thinking or a saved chat."""
    yield RunStartedEvent(**ids)
    run = Run(llm=llm, session=input.thread_id, thinking=False)
    if title := text_of(await ask(run, [HumanMessage(input.messages[-1].content)])):
        message_id = uuid4().hex
        yield TextMessageStartEvent(message_id=message_id, role="assistant")
        yield TextMessageContentEvent(message_id=message_id, delta=title)
        yield TextMessageEndEvent(message_id=message_id)
    yield RunFinishedEvent(**ids)


class DemoAgent(LangGraphAgent):
    async def run(self, input: RunAgentInput):
        # The page sends the whole conversation, so every run starts clean. A kept copy would go
        # wrong when somebody edits a message, regenerates a reply or restarts this server.
        private = uuid4().hex
        props = input.forwarded_props if isinstance(input.forwarded_props, dict) else {}
        thinking = props.get("thinking")
        ids = {"thread_id": input.thread_id, "run_id": input.run_id}
        quiet = set()
        try:
            async with asyncio.timeout(TIME_LIMIT), chat_model(Provider.default(), TIME_LIMIT) as llm:
                if input.thread_id.startswith(TITLE_THREAD):
                    async for event in name_chat(llm, input, ids):
                        yield event
                    return
                run = await Run(llm=llm, session=input.thread_id,
                                thinking=thinking if isinstance(thinking, bool) else None).load()
                self.config = {"configurable": {"run": run}, "recursion_limit": STEP_LIMIT}
                clean = input.model_copy(update={"thread_id": private, "state": {}, "context": [], "resume": None,
                                                 "forwarded_props": {}})
                async for event in super().run(clean):
                    match event.type:
                        case EventType.RUN_STARTED:
                            yield RunStartedEvent(**ids)
                        case EventType.RUN_FINISHED:
                            yield RunFinishedEvent(**ids)
                        case EventType.RUN_ERROR:
                            yield RunErrorEvent(code="INFERENCE_FAILED", message=FAILED)
                        # OmniChatKit reads thoughts from text between these tags.
                        case EventType.REASONING_MESSAGE_START:
                            yield TextMessageStartEvent(message_id=event.message_id, role="assistant")
                            yield TextMessageContentEvent(message_id=event.message_id, delta="<think>")
                        case EventType.REASONING_MESSAGE_CONTENT:
                            yield TextMessageContentEvent(message_id=event.message_id, delta=event.delta)
                        case EventType.REASONING_MESSAGE_END:
                            yield TextMessageContentEvent(message_id=event.message_id, delta="</think>")
                            yield TextMessageEndEvent(message_id=event.message_id)
                        case EventType.CUSTOM if event.name == "a2ui":
                            yield event
                        case kind if kind in SHOWN:
                            if kind == EventType.TOOL_CALL_START and event.tool_call_name in QUIET:
                                quiet.add(event.tool_call_id)
                            if kind == EventType.TOOL_CALL_RESULT and event.tool_call_id in quiet:
                                event.content = "Done"
                            yield event
        except Exception as exc:
            logger.error("Agent run failed (%s)", type(exc).__name__)
            yield RunErrorEvent(code="INFERENCE_FAILED", message=FAILED)
        finally:
            self.graph.checkpointer.delete_thread(private)
