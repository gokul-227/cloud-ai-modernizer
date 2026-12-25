"""YAML loading for untrusted repository files.

``yaml.safe_load`` builds anchors and aliases as shared objects, so a 1 KB file can describe a structure
with billions of nodes ("billion laughs") or a cycle; any analyzer that walks the result would then spin
for hours or recurse without end. These loaders compose the node graph first and refuse documents whose
expanded size exceeds ``MAX_NODES`` or that contain a cycle, by raising ``yaml.YAMLError`` like any
other unparsable file.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import yaml

MAX_NODES = 200_000


class YamlTooComplex(yaml.YAMLError):
    pass


def _children(node: yaml.Node) -> list[yaml.Node]:
    if isinstance(node, yaml.SequenceNode):
        return list(node.value)
    if isinstance(node, yaml.MappingNode):
        return [n for pair in node.value for n in pair]
    return []


def expanded_size(root: yaml.Node, limit: int = MAX_NODES) -> int:
    """Node count with every alias expanded; raises YamlTooComplex past ``limit`` or on a cycle."""
    size: dict[int, int] = {}
    open_: set[int] = set()
    stack: list[tuple[yaml.Node, bool]] = [(root, False)]
    while stack:
        node, closing = stack.pop()
        key = id(node)
        if closing:
            open_.discard(key)
            size[key] = 1 + sum(size[id(c)] for c in _children(node))
            if size[key] > limit:
                raise YamlTooComplex(f"YAML document expands to more than {limit} nodes")
            continue
        if key in size:
            continue
        if key in open_:
            raise YamlTooComplex("YAML document refers to itself")
        open_.add(key)
        stack.append((node, True))
        for child in _children(node):
            if id(child) in open_:
                raise YamlTooComplex("YAML document refers to itself")
            if id(child) not in size:
                stack.append((child, False))
    return size[id(root)]


def load(text: str, loader: type[yaml.SafeLoader] = yaml.SafeLoader) -> Any:
    ld = loader(text)
    try:
        node = ld.get_single_node()
        if node is None:
            return None
        expanded_size(node)
        return ld.construct_document(node)
    except RecursionError as exc:  # nesting deeper than the interpreter allows
        raise YamlTooComplex("YAML document is nested too deeply") from exc
    finally:
        ld.dispose()


def load_all(text: str, loader: type[yaml.SafeLoader] = yaml.SafeLoader) -> Iterator[Any]:
    ld = loader(text)
    budget = MAX_NODES
    try:
        while ld.check_node():
            node = ld.get_node()
            if node is None:  # check_node() guarantees one; keeps the type checker honest
                break
            budget -= expanded_size(node, budget)
            yield ld.construct_document(node)
    except RecursionError as exc:
        raise YamlTooComplex("YAML document is nested too deeply") from exc
    finally:
        ld.dispose()
