// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract OverflowClean {
    uint256 public count;

    function inc(uint256 amount) public {
        count += amount;
    }
}
