// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract WeakRandomVuln {
    function roll() public view returns (uint256) {
        uint256 random = uint256(keccak256(abi.encodePacked(block.timestamp, msg.sender))) % 100;
        return random;
    }
}
