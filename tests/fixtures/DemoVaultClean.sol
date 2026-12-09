// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

// DemoVaultClean: the same vault with all three findings fixed.
// Expected audit result: 0 findings.
contract DemoVaultClean {
    mapping(address => uint256) public balances;
    address public owner;
    bool private locked;

    modifier nonReentrant() {
        require(!locked, "reentrant");
        locked = true;
        _;
        locked = false;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    function deposit() public payable {
        balances[msg.sender] += msg.value;
    }

    function withdraw(uint256 amount) public nonReentrant {
        require(balances[msg.sender] >= amount, "insufficient");
        balances[msg.sender] -= amount;
        (bool sent, ) = msg.sender.call{value: amount}("");
        require(sent, "transfer failed");
    }

    function rescue() public onlyOwner {
        payable(owner).transfer(address(this).balance);
    }

    function emergencyCall(address target, bytes memory data) public onlyOwner {
        require(target != address(0), "zero address");
        (bool ok, ) = target.call(data);
        require(ok, "call failed");
    }
}
