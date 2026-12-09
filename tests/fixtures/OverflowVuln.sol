// SPDX-License-Identifier: MIT
pragma solidity ^0.7.6;

contract OverflowVuln {
    uint256 public count;

    function inc(uint256 amount) public {
        count += amount;
    }
}
