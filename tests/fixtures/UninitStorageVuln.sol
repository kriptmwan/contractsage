// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract UninitStorageVuln {
    struct Item {
        uint256 value;
    }

    mapping(uint256 => Item) public items;

    function get(uint256 id) public view returns (uint256) {
        Item storage item;
        item = items[id];
        return item.value;
    }
}
